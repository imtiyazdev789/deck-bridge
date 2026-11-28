use std::{collections::HashMap, process::Command};

use deckbridge_protocol::{AdbTunnelStatus, PROTO_VERSION};
use mdns_sd::{ServiceDaemon, ServiceInfo};
use tracing::warn;

use crate::error::{CoreError, CoreResult};

pub const MDNS_SERVICE_TYPE: &str = "_deckbridge._tcp.local.";

pub struct MdnsAdvertiser {
    daemon: Option<ServiceDaemon>,
    service_fullname: Option<String>,
}

impl MdnsAdvertiser {
    pub fn start(host_name: &str, port: u16, host_fp: &str) -> Result<Self, String> {
        let daemon = ServiceDaemon::new().map_err(|e| format!("mDNS init failed: {e}"))?;
        let mut props = HashMap::new();
        props.insert("host".to_string(), host_name.to_string());
        props.insert("port".to_string(), port.to_string());
        props.insert("fp".to_string(), host_fp.to_string());
        props.insert("proto_v".to_string(), PROTO_VERSION.to_string());

        let sanitized_host: String = host_name
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '-' {
                    c
                } else {
                    '-'
                }
            })
            .collect();
        let instance_name = format!("deckbridge-{sanitized_host}");
        let host_fqdn = format!("{sanitized_host}.local.");

        let info = ServiceInfo::new(
            MDNS_SERVICE_TYPE,
            &instance_name,
            &host_fqdn,
            "",
            port,
            Some(props),
        )
        .map_err(|e| format!("mDNS ServiceInfo failed: {e}"))?
        .enable_addr_auto();

        let fullname = info.get_fullname().to_string();
        if let Err(err) = daemon.register(info) {
            let _ = daemon.shutdown();
            return Err(format!("mDNS register failed: {err}"));
        }

        Ok(Self {
            daemon: Some(daemon),
            service_fullname: Some(fullname),
        })
    }

    pub fn stop(&mut self) {
        if let (Some(daemon), Some(fullname)) = (self.daemon.take(), self.service_fullname.take()) {
            if let Err(e) = daemon.unregister(&fullname) {
                warn!("mDNS unregister warning: {e}");
            }
            let _ = daemon.shutdown();
        }
    }
}

impl Drop for MdnsAdvertiser {
    fn drop(&mut self) {
        self.stop();
    }
}

#[derive(Debug, Clone, Default)]
pub struct AdbManager {
    pub adb_path: Option<String>,
}

impl AdbManager {
    pub fn new(adb_path: Option<String>) -> Self {
        Self { adb_path }
    }

    fn bin(&self) -> &str {
        self.adb_path
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("adb")
    }

    pub fn probe_devices(&self) -> (bool, Vec<String>, Option<String>) {
        let out = Command::new(self.bin()).args(["devices"]).output();
        match out {
            Ok(output) if output.status.success() => {
                let stdout = String::from_utf8_lossy(&output.stdout);
                let devices = stdout
                    .lines()
                    .skip(1)
                    .filter_map(|line| {
                        let mut parts = line.split_whitespace();
                        let serial = parts.next()?;
                        let state = parts.next()?;
                        if state == "device" {
                            Some(serial.to_string())
                        } else {
                            None
                        }
                    })
                    .collect();
                (true, devices, None)
            }
            Ok(output) => {
                let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
                (true, vec![], Some(err))
            }
            Err(err) => (false, vec![], Some(err.to_string())),
        }
    }

    pub fn enable_reverse(&self, port: u16) -> CoreResult<AdbTunnelStatus> {
        let (available, devices, probe_err) = self.probe_devices();
        if !available {
            return Err(CoreError::Adb(
                probe_err.unwrap_or_else(|| "adb binary not found on PATH".to_string()),
            ));
        }
        if devices.is_empty() {
            return Ok(AdbTunnelStatus {
                enabled: true,
                adb_available: true,
                attached_devices: vec![],
                active: false,
                last_error: Some("No authorized Android USB device detected".to_string()),
            });
        }

        let spec = format!("tcp:{port}");
        let out = Command::new(self.bin())
            .args(["reverse", &spec, &spec])
            .output()
            .map_err(|e| CoreError::Adb(e.to_string()))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(CoreError::Adb(err));
        }

        Ok(AdbTunnelStatus {
            enabled: true,
            adb_available: true,
            attached_devices: devices,
            active: true,
            last_error: None,
        })
    }

    pub fn disable_reverse(&self, port: u16) -> AdbTunnelStatus {
        let spec = format!("tcp:{port}");
        let (available, devices, _) = self.probe_devices();
        if available && !devices.is_empty() {
            let _ = Command::new(self.bin())
                .args(["reverse", "--remove", &spec])
                .output();
        }
        AdbTunnelStatus {
            enabled: false,
            adb_available: available,
            attached_devices: devices,
            active: false,
            last_error: None,
        }
    }
}
