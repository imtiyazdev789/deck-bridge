import {
  Battery,
  BatteryCharging,
  Cable,
  Copy,
  Flame,
  Play,
  QrCode,
  Smartphone,
  Square,
  Wifi,
} from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type {
  ConnectedDeviceHealth,
  LogEntry,
  ServerStatusSnapshot,
} from "@deckbridge/protocol";

interface ConnectViewProps {
  server: ServerStatusSnapshot;
  connectedHealth: ConnectedDeviceHealth[];
  logs: LogEntry[];
  onStartServer: () => void;
  onStopServer: () => void;
  onBeginPairing: () => void;
  onToggleAdb: (enabled: boolean) => void;
  onRevokeDevice: (deviceId: string) => void;
}

export function ConnectView({
  server,
  connectedHealth,
  logs,
  onStartServer,
  onStopServer,
  onBeginPairing,
  onToggleAdb,
  onRevokeDevice,
}: ConnectViewProps) {
  const isRunning = server.state !== "stopped";

  const statusColors: Record<ServerStatusSnapshot["state"], string> = {
    connected:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    listening:
      "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
    stopped:
      "bg-slate-100 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400 border-slate-200 dark:border-neutral-700",
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
                Connect & Status
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusColors[server.state]}`}
              >
                <span className="h-2 w-2 rounded-full bg-current" />
                {server.state === "connected"
                  ? `${server.connected_count} Phone Connected`
                  : server.state === "listening"
                    ? `Listening on :${server.port}`
                    : "Server Stopped"}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-neutral-400">
              Host{" "}
              <span className="font-mono text-slate-800 dark:text-neutral-200">
                {server.host_name}
              </span>{" "}
              • Auto-Discovery:{" "}
              <span
                className={
                  server.mdns_active
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-400"
                }
              >
                {server.mdns_active ? "Active" : server.mdns_error ?? "Inactive"}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => onToggleAdb(!server.adb_tunnel.enabled)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                server.adb_tunnel.enabled
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                  : "border-slate-200 dark:border-neutral-700 bg-slate-100 dark:bg-neutral-800/70 text-slate-700 dark:text-neutral-300 hover:bg-slate-200 dark:hover:bg-neutral-800"
              }`}
            >
              <Cable className="h-4 w-4" />
              USB Cable {server.adb_tunnel.active ? "Active" : server.adb_tunnel.enabled ? "Waiting" : "Off"}
            </button>

            <button
              onClick={isRunning ? onStopServer : onStartServer}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                isRunning
                  ? "border border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300 hover:bg-red-500/25"
                  : "bg-emerald-600 text-white hover:bg-emerald-500"
              }`}
            >
              {isRunning ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isRunning ? "Stop Server" : "Start Server"}
            </button>

            <button
              onClick={onBeginPairing}
              disabled={!isRunning}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40"
            >
              <QrCode className="h-4 w-4" />
              Pair New Phone
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {server.lan_ips.length > 0 ? (
            server.lan_ips.map((ip) => (
              <button
                key={ip}
                onClick={() => void writeText(`${ip}:${server.port}`)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 px-3 py-1.5 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:border-sky-500/40 hover:text-sky-600 dark:hover:text-sky-300"
              >
                <Wifi className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
                {ip}:{server.port}
                <Copy className="h-3 w-3 text-slate-400 dark:text-neutral-500" />
              </button>
            ))
          ) : (
            <span className="text-xs text-slate-500 dark:text-neutral-500">
              No active Wi-Fi or local network address detected.
            </span>
          )}
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
          Connected Phones ({connectedHealth.length})
        </h2>

        {connectedHealth.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-neutral-800 bg-white/60 dark:bg-neutral-900/30 py-12 text-center">
            <Smartphone className="h-10 w-10 text-slate-400 dark:text-neutral-600 mb-3" />
            <p className="text-sm font-medium text-slate-700 dark:text-neutral-300">
              No phones connected yet
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-neutral-500">
              Click <span className="text-sky-600 dark:text-sky-400">Pair New Phone</span> to scan a
              QR code over Wi-Fi, or connect via USB with USB Cable mode enabled.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {connectedHealth.map((dev) => (
              <div
                key={dev.device_id}
                className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-5 space-y-4 shadow-xs"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {dev.device_name}
                    </h3>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-neutral-800 px-2 py-0.5 text-slate-700 dark:text-neutral-300">
                        {dev.transport === "usb_adb" ? (
                          <Cable className="h-3 w-3 text-sky-500" />
                        ) : (
                          <Wifi className="h-3 w-3 text-emerald-500" />
                        )}
                        {dev.transport === "usb_adb" ? "USB Cable" : "Wi-Fi"}
                      </span>
                      {dev.rtt_ms !== null && <span>{dev.rtt_ms} ms RTT</span>}
                    </div>
                  </div>
                  <button
                    onClick={() => onRevokeDevice(dev.device_id)}
                    className="rounded-lg border border-slate-200 dark:border-neutral-700 px-2.5 py-1 text-xs text-slate-700 dark:text-neutral-300 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-300"
                  >
                    Revoke
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
                      <span>Battery</span>
                      {dev.is_charging ? (
                        <BatteryCharging className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <Battery className="h-4 w-4 text-slate-400 dark:text-neutral-400" />
                      )}
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-lg font-bold text-slate-900 dark:text-white">
                        {dev.battery_pct}%
                      </span>
                      <span className="text-xs text-slate-500 dark:text-neutral-500">
                        {dev.is_charging ? "Charging" : "Discharging"}
                      </span>
                    </div>
                    {dev.battery_alert && (
                      <span className="mt-1 inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        Charge Cap Alert
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
                      <span>Temperature</span>
                      <Flame
                        className={`h-4 w-4 ${dev.thermal_alert ? "text-red-500" : "text-slate-400 dark:text-neutral-400"}`}
                      />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-lg font-bold text-slate-900 dark:text-white">
                        {dev.temp_celsius !== null ? `${dev.temp_celsius.toFixed(1)}°C` : "N/A"}
                      </span>
                      {dev.thermal_status && (
                        <span className="text-xs capitalize text-slate-500 dark:text-neutral-500">
                          {dev.thermal_status}
                        </span>
                      )}
                    </div>
                    {dev.thermal_alert && (
                      <span className="mt-1 inline-block rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-300">
                        Thermal Alert
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/50 p-4">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
          Recent Events
        </h3>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-neutral-500">No events recorded yet.</p>
        ) : (
          <div className="space-y-1 font-mono text-xs">
            {logs.slice(0, 6).map((log, i) => (
              <div key={`${log.timestamp_ms}-${i}`} className="flex gap-2 text-slate-700 dark:text-neutral-300">
                <span className="text-slate-400 dark:text-neutral-500">[{log.source}]</span>
                <span
                  className={
                    log.level === "error"
                      ? "text-red-600 dark:text-red-400"
                      : log.level === "warn"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-slate-700 dark:text-neutral-300"
                  }
                >
                  {log.message}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
