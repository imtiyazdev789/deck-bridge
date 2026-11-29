use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use deckbridge_protocol::{DiskUsage, ProcessSummary, ServerMessage};
use nvml_wrapper::{Nvml, enum_wrappers::device::TemperatureSensor};
use sysinfo::{
    Components, CpuRefreshKind, Disks, MemoryRefreshKind, Networks, ProcessRefreshKind,
    ProcessesToUpdate, RefreshKind, System,
};
use tokio::sync::{Notify, broadcast};
use tokio_util::sync::CancellationToken;
use tracing::{debug, info};

use crate::{
    adapters::{PlatformAdapter, create_platform_adapter},
    ai_monitor::AiUsageMonitor,
    auth::unix_timestamp_ms,
};

#[derive(Clone)]
pub struct TelemetryHub {
    tx: broadcast::Sender<ServerMessage>,
    wake: Arc<Notify>,
    adapter: Arc<dyn PlatformAdapter>,
}

impl TelemetryHub {
    pub fn new() -> Self {
        Self::with_adapter(Arc::from(create_platform_adapter()))
    }

    pub fn with_adapter(adapter: Arc<dyn PlatformAdapter>) -> Self {
        let (tx, _) = broadcast::channel(64);
        Self {
            tx,
            wake: Arc::new(Notify::new()),
            adapter,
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

        tokio::spawn(async move {
            let mut collector = TelemetryCollector::with_adapter(adapter);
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
                    let slow_msg = collector.sample_slow();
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
    ai_monitor: AiUsageMonitor,
}

impl TelemetryCollector {
    pub fn new() -> Self {
        Self::with_adapter(Arc::from(create_platform_adapter()))
    }

    pub fn with_adapter(adapter: Arc<dyn PlatformAdapter>) -> Self {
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
            ai_monitor: AiUsageMonitor::default(),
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
        let (gpu_load_pct, gpu_vram_used_mb, _) = self.read_gpu_metrics();
        let media = self.adapter.read_now_playing();

        ServerMessage::TelemetryFastTick {
            timestamp_ms: unix_timestamp_ms(),
            cpu_load_pct,
            cpu_temp_c,
            ram_used_mb,
            ram_total_mb,
            gpu_load_pct,
            gpu_vram_used_mb: gpu_vram_used_mb.map(|v| v.min(u32::MAX as u64) as u32),
            net_rx_kbps,
            net_tx_kbps,
            media,
        }
    }

    pub fn sample_slow(&mut self) -> ServerMessage {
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

        let (_, _, gpu_temp_c) = self.read_gpu_metrics();
        let ai_usage = self.ai_monitor.sample();

        ServerMessage::TelemetrySlowTick {
            timestamp_ms: unix_timestamp_ms(),
            gpu_temp_c,
            disks,
            top_processes,
            ai_usage,
        }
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

    fn read_gpu_metrics(&self) -> (Option<f32>, Option<u64>, Option<f32>) {
        let Some(nvml) = &self.nvml else {
            return (None, None, None);
        };
        let Ok(device) = nvml.device_by_index(0) else {
            return (None, None, None);
        };
        let load = device.utilization_rates().ok().map(|u| u.gpu as f32);
        let vram_mb = device.memory_info().ok().map(|m| m.used / (1024 * 1024));
        let temp = device
            .temperature(TemperatureSensor::Gpu)
            .ok()
            .map(|t| t as f32);
        (load, vram_mb, temp)
    }
}

impl Default for TelemetryCollector {
    fn default() -> Self {
        Self::new()
    }
}
