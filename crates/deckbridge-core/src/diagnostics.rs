use std::net::{IpAddr, SocketAddr, TcpListener};

use deckbridge_protocol::{DiagnosticsReport, FirewallHint};

use crate::{discovery::AdbManager, telemetry::TelemetryCollector};

pub fn enumerate_lan_ipv4() -> Vec<String> {
    let Ok(ifaces) = if_addrs::get_if_addrs() else {
        return vec![];
    };
    let mut ips: Vec<String> = ifaces
        .into_iter()
        .filter_map(|iface| match iface.addr.ip() {
            IpAddr::V4(v4) if !v4.is_loopback() && !v4.is_link_local() => Some(v4.to_string()),
            _ => None,
        })
        .collect();
    ips.sort();
    ips.dedup();
    ips
}

pub fn can_bind_port(bind_ip: [u8; 4], port: u16) -> bool {
    TcpListener::bind(SocketAddr::from((bind_ip, port))).is_ok()
}

pub fn build_firewall_hints(lan_port: u16) -> Vec<FirewallHint> {
    vec![
        FirewallHint {
            os: "Windows (PowerShell Admin)".to_string(),
            command: format!(
                "New-NetFirewallRule -DisplayName \"DeckBridge\" -Direction Inbound -Protocol TCP -LocalPort {lan_port} -Action Allow"
            ),
            description: "Allow incoming mobile connections from your local Wi-Fi network"
                .to_string(),
        },
        FirewallHint {
            os: "Linux (UFW)".to_string(),
            command: format!("sudo ufw allow {lan_port}/tcp comment 'DeckBridge'"),
            description: "Permit LAN TCP traffic to DeckBridge on Ubuntu/Debian/Arch".to_string(),
        },
        FirewallHint {
            os: "macOS".to_string(),
            command: "System Settings > Network > Firewall > Options > Allow DeckBridge"
                .to_string(),
            description: "Approve incoming connections in macOS Application Firewall".to_string(),
        },
    ]
}

pub fn run_diagnostics(
    lan_port: u16,
    webhook_port: u16,
    server_running: bool,
    mdns_status: String,
    adb_path: Option<String>,
) -> DiagnosticsReport {
    let lan_port_available = server_running || can_bind_port([0, 0, 0, 0], lan_port);
    let webhook_port_available = can_bind_port([127, 0, 0, 1], webhook_port);
    let lan_ips = enumerate_lan_ipv4();
    let (adb_available, adb_devices, _) = AdbManager::new(adb_path).probe_devices();

    let mut collector = TelemetryCollector::new();
    let nvml_available = collector.has_nvml();
    let cpu_temp_available = collector.has_cpu_temp();

    DiagnosticsReport {
        lan_port_available,
        webhook_port_available,
        lan_ips,
        mdns_status,
        adb_available,
        adb_devices,
        nvml_available,
        cpu_temp_available,
        firewall_hints: build_firewall_hints(lan_port),
    }
}
