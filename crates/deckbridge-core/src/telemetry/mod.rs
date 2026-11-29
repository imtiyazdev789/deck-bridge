use std::{
    net::{SocketAddr, TcpStream},
    sync::Arc,
    time::{Duration, Instant},
};

use deckbridge_protocol::{
    AppSettings, DiskUsage, PortStatus, ProcessSummary, ServerMessage, default_watched_ports,
};
use nvml_wrapper::{Nvml, enum_wrappers::device::TemperatureSensor};
use sysinfo::{
    Components, CpuRefreshKind, Disks, MemoryRefreshKind, Networks, ProcessRefreshKind,
    ProcessesToUpdate, RefreshKind, System,
};
use tokio::sync::{Notify, RwLock, broadcast};
use tokio_util::sync::CancellationToken;
use tracing::{debug, info};

use crate::{
    adapters::{PlatformAdapter, create_platform_adapter},
    ai_monitor::AiUsageMonitor,
    auth::unix_timestamp_ms,
    docker::DockerMonitor,
    obs::probe_obs_status,
};

#[derive(Clone)]
pub struct TelemetryHub {
    tx: broadcast::Sender<ServerMessage>,
    wake: Arc<Notify>,
    adapter: Arc<dyn PlatformAdapter>,
    settings: Arc<RwLock<AppSettings>>,
}

impl TelemetryHub {
    pub fn new() -> Self {
        Self::with_deps(
            Arc::from(create_platform_adapter()),
            Arc::new(RwLock::new(AppSettings::default())),
        )
    }

    pub fn with_adapter(adapter: Arc<dyn PlatformAdapter>) -> Self {
        Self::with_deps(adapter, Arc::new(RwLock::new(AppSettings::default())))
    }

    pub fn with_deps(
        adapter: Arc<dyn PlatformAdapter>,
        settings: Arc<RwLock<AppSettings>>,
    ) -> Self {
        let (tx, _) = broadcast::channel(64);
        Self {
            tx,
            wake: Arc::new(Notify::new()),
            adapter,
            settings,
        }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<ServerMessage> {
        let rx = self.tx.subscribe();
        self.wake.notify_one();
        rx
    }

    pub fn subscriber_count(&self) -> usize {
        self.tx.receiver_count()
    }

    pub fn spawn_loop(&self, cancel: CancellationToken) {
        let tx = self.tx.clone();
        let wake = Arc::clone(&self.wake);
        let adapter = Arc::clone(&self.adapter);
        let settings = Arc::clone(&self.settings);

        tokio::spawn(async move {
            let mut collector = TelemetryCollector::with_deps(adapter, settings);
            let mut fast_tick_count: u64 = 0;

            loop {
                if cancel.is_cancelled() {
                    break;
                }

                // Pause polling completely when zero phones are subscribed.
                if tx.receiver_count() == 0 {
                    debug!("telemetry paused (0 connected phones)");
                    tokio::select! {
                        _ = cancel.cancelled() => break,
                        _ = wake.notified() => {
                            fast_tick_count = 0;
                            collector.reset_net_baseline();
                            continue;
                        }
                    }
                }

                let fast_msg = collector.sample_fast();
                let _ = tx.send(fast_msg);

                if fast_tick_count.is_multiple_of(3) {
                    let slow_msg = collector.sample_slow().await;
                    let _ = tx.send(slow_msg);
                }
                fast_tick_count = fast_tick_count.wrapping_add(1);

                tokio::select! {
                    _ = cancel.cancelled() => break,
                    _ = tokio::time::sleep(Duration::from_millis(1000)) => {}
                }
            }
            info!("telemetry loop stopped");
        });
    }
}

impl Default for TelemetryHub {
    fn default() -> Self {
        Self::new()
    }
}

pub struct TelemetryCollector {
    sys: Option<System>,
    disks: Option<Disks>,
    networks: Option<Networks>,
    components: Option<Components>,
    nvml: Option<Nvml>,
    last_net_sample: Instant,
    adapter: Arc<dyn PlatformAdapter>,
    settings: Arc<RwLock<AppSettings>>,
    ai_monitor: AiUsageMonitor,
    docker_monitor: DockerMonitor,
}

#[derive(Default)]
struct GpuSample {
    load_pct: Option<f32>,
    vram_used_mb: Option<u32>,
    vram_total_mb: Option<u32>,
    temp_c: Option<f32>,
    power_watts: Option<f32>,
    fan_pct: Option<u32>,
}

impl TelemetryCollector {
    pub fn new() -> Self {
        Self::with_deps(
            Arc::from(create_platform_adapter()),
            Arc::new(RwLock::new(AppSettings::default())),
        )
    }

    pub fn with_adapter(adapter: Arc<dyn PlatformAdapter>) -> Self {
        Self::with_deps(adapter, Arc::new(RwLock::new(AppSettings::default())))
    }

    pub fn with_deps(
        adapter: Arc<dyn PlatformAdapter>,
        settings: Arc<RwLock<AppSettings>>,
    ) -> Self {
        let refresh = RefreshKind::nothing()
            .with_cpu(CpuRefreshKind::everything())
            .with_memory(MemoryRefreshKind::everything());
        let sys = System::new_with_specifics(refresh).ok();
        let disks = Disks::new_with_refreshed_list().ok();
        let networks = Networks::new_with_refreshed_list().ok();
        let components = Components::new_with_refreshed_list().ok();
        let nvml = Nvml::init().ok();

        Self {
            sys,
            disks,
            networks,
            components,
            nvml,
            last_net_sample: Instant::now(),
            adapter,
            settings,
            ai_monitor: AiUsageMonitor::default(),
            docker_monitor: DockerMonitor::default(),
        }
    }

    pub fn has_nvml(&self) -> bool {
        self.nvml.is_some()
    }

    pub fn has_cpu_temp(&mut self) -> bool {
        if let Some(components) = &mut self.components {
            components.refresh(true);
        }
        self.read_cpu_temp().is_some()
    }

    pub fn reset_net_baseline(&mut self) {
        if let Some(networks) = &mut self.networks {
            networks.refresh(true);
        }
        self.last_net_sample = Instant::now();
    }

    pub fn sample_fast(&mut self) -> ServerMessage {
        let (cpu_load_pct, ram_used_mb, ram_total_mb) = if let Some(sys) = &mut self.sys {
            sys.refresh_specifics(
                RefreshKind::nothing()
                    .with_cpu(CpuRefreshKind::everything())
                    .with_memory(MemoryRefreshKind::everything()),
            );
            (
                sys.global_cpu_usage(),
                (sys.used_memory() / (1024 * 1024)).min(u32::MAX as u64) as u32,
                (sys.total_memory() / (1024 * 1024)).min(u32::MAX as u64) as u32,
            )
        } else {
            (0.0, 0, 0)
        };

        let elapsed_secs = self.last_net_sample.elapsed().as_secs_f64().max(0.2);
        self.last_net_sample = Instant::now();

        let (net_rx_kbps, net_tx_kbps) = if let Some(networks) = &mut self.networks {
            networks.refresh(true);
            let mut rx_bytes: u64 = 0;
            let mut tx_bytes: u64 = 0;
            for (_iface, data) in &*networks {
                rx_bytes = rx_bytes.saturating_add(data.received());
                tx_bytes = tx_bytes.saturating_add(data.transmitted());
            }
            (
                ((rx_bytes as f64 / 1024.0) / elapsed_secs)
                    .round()
                    .min(u32::MAX as f64) as u32,
                ((tx_bytes as f64 / 1024.0) / elapsed_secs)
                    .round()
                    .min(u32::MAX as f64) as u32,
            )
        } else {
            (0, 0)
        };

        let cpu_temp_c = self.read_cpu_temp();
        let gpu = self.read_gpu_metrics();
        let media = self.adapter.read_now_playing();

        ServerMessage::TelemetryFastTick {
            timestamp_ms: unix_timestamp_ms(),
            cpu_load_pct,
            cpu_temp_c,
            ram_used_mb,
            ram_total_mb,
            gpu_load_pct: gpu.load_pct,
            gpu_vram_used_mb: gpu.vram_used_mb,
            gpu_vram_total_mb: gpu.vram_total_mb,
            gpu_power_watts: gpu.power_watts,
            gpu_fan_pct: gpu.fan_pct,
            net_rx_kbps,
            net_tx_kbps,
            media,
        }
    }

    pub async fn sample_slow(&mut self) -> ServerMessage {
        if let Some(components) = &mut self.components {
            components.refresh(true);
        }
        let disks = if let Some(disks) = &mut self.disks {
            disks.refresh(true);
            disks
                .iter()
                .filter(|d| d.total_space() > 0)
                .map(|d| {
                    let total_gb = d.total_space() as f32 / (1024.0 * 1024.0 * 1024.0);
                    let avail_gb = d.available_space() as f32 / (1024.0 * 1024.0 * 1024.0);
                    DiskUsage {
                        mount_point: d.mount_point().to_string_lossy().to_string(),
                        used_gb: (total_gb - avail_gb).max(0.0),
                        total_gb,
                    }
                })
                .collect()
        } else {
            vec![]
        };

        let top_processes = if let Some(sys) = &mut self.sys {
            sys.refresh_processes_specifics(
                ProcessesToUpdate::All,
                true,
                ProcessRefreshKind::nothing().with_cpu().with_memory(),
            );
            let mut procs: Vec<ProcessSummary> = sys
                .processes()
                .iter()
                .map(|(pid, p)| ProcessSummary {
                    pid: pid.as_u32(),
                    name: p.name().to_string_lossy().to_string(),
                    cpu_pct: p.cpu_usage(),
                    ram_mb: (p.memory() / (1024 * 1024)).min(u32::MAX as u64) as u32,
                })
                .collect();

            procs.sort_by(|a, b| {
                b.cpu_pct
                    .partial_cmp(&a.cpu_pct)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| b.ram_mb.cmp(&a.ram_mb))
            });
            procs.truncate(5);
            procs
        } else {
            vec![]
        };

        let gpu = self.read_gpu_metrics();
        let ai_usage = self.ai_monitor.sample();
        let audio_outputs = self.adapter.list_audio_outputs();
        let dev_ports = self.probe_dev_ports();

        let (obs_enabled, obs_port, obs_password, docker_enabled) = {
            let s = self.settings.read().await;
            (
                s.obs_enabled,
                s.obs_ws_port,
                s.obs_ws_password.clone(),
                s.docker_enabled,
            )
        };

        let obs = if obs_enabled {
            probe_obs_status(obs_port, &obs_password).await
        } else {
            None
        };

        let docker_containers = if docker_enabled {
            self.docker_monitor.sample()
        } else {
            vec![]
        };

        ServerMessage::TelemetrySlowTick {
            timestamp_ms: unix_timestamp_ms(),
            gpu_temp_c: gpu.temp_c,
            disks,
            top_processes,
            ai_usage,
            audio_outputs,
            dev_ports,
            obs,
            docker_containers,
        }
    }

    fn probe_dev_ports(&self) -> Vec<PortStatus> {
        let ports = self
            .settings
            .try_read()
            .map(|s| s.watched_ports.clone())
            .unwrap_or_else(|_| default_watched_ports());

        ports
            .into_iter()
            .take(12)
            .map(|port| {
                let addr = SocketAddr::from(([127, 0, 0, 1], port));
                let open = TcpStream::connect_timeout(&addr, Duration::from_millis(12)).is_ok();
                PortStatus {
                    port,
                    label: friendly_port_label(port),
                    open,
                }
            })
            .collect()
    }

    fn read_cpu_temp(&self) -> Option<f32> {
        let components = self.components.as_ref()?;
        let mut fallback: Option<f32> = None;
        for comp in components {
            let label = comp.label().to_ascii_lowercase();
            if let Some(temp) = comp.temperature()
                && temp > 0.0
                && temp < 140.0
            {
                if label.contains("cpu") || label.contains("tctl") || label.contains("package") {
                    return Some(temp);
                }
                if fallback.is_none() {
                    fallback = Some(temp);
                }
            }
        }
        fallback
    }

    fn read_gpu_metrics(&self) -> GpuSample {
        let Some(nvml) = &self.nvml else {
            return GpuSample::default();
        };
        let Ok(device) = nvml.device_by_index(0) else {
            return GpuSample::default();
        };
        let mem = device.memory_info().ok();
        GpuSample {
            load_pct: device.utilization_rates().ok().map(|u| u.gpu as f32),
            vram_used_mb: mem
                .as_ref()
                .map(|m| (m.used / (1024 * 1024)).min(u32::MAX as u64) as u32),
            vram_total_mb: mem
                .as_ref()
                .map(|m| (m.total / (1024 * 1024)).min(u32::MAX as u64) as u32),
            temp_c: device
                .temperature(TemperatureSensor::Gpu)
                .ok()
                .map(|t| t as f32),
            power_watts: device.power_usage().ok().map(|mw| mw as f32 / 1000.0),
            fan_pct: device.fan_speed(0).ok(),
        }
    }
}

fn friendly_port_label(port: u16) -> String {
    match port {
        3000 => "App :3000".to_string(),
        4200 => "Web :4200".to_string(),
        5173 => "Vite :5173".to_string(),
        5432 => "Postgres".to_string(),
        6379 => "Redis".to_string(),
        8000 => "API :8000".to_string(),
        8080 => "HTTP :8080".to_string(),
        8765 => "DeckBridge".to_string(),
        8766 => "Webhook".to_string(),
        27017 => "MongoDB".to_string(),
        _ => format!("Port {port}"),
    }
}

impl Default for TelemetryCollector {
    fn default() -> Self {
        Self::new()
    }
}
