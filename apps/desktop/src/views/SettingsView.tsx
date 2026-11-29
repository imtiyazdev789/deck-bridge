import { useState } from "react";
import { Activity, Copy, Monitor, Moon, ShieldAlert, Sun, Trash2 } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type {
  AppSettings,
  DiagnosticsReport,
  LogEntry,
  PairedDeviceSummary,
  ThemeMode,
} from "@deckbridge/protocol";

interface SettingsViewProps {
  settings: AppSettings;
  pairedDevices: PairedDeviceSummary[];
  diagnostics: DiagnosticsReport | null;
  logs: LogEntry[];
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onRevokeDevice: (deviceId: string) => Promise<void>;
  onRunDiagnostics: () => Promise<void>;
}

const THEME_MODES: { id: ThemeMode; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
  { id: "system", label: "System", icon: Monitor },
];

export function SettingsView({
  settings,
  pairedDevices,
  diagnostics,
  logs,
  onSaveSettings,
  onRevokeDevice,
  onRunDiagnostics,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [portsInput, setPortsInput] = useState<string>(() =>
    (settings.watched_ports ?? []).join(", "),
  );

  const toggle = (key: keyof AppSettings) => {
    const next = { ...draft, [key]: !draft[key] } as AppSettings;
    setDraft(next);
    void onSaveSettings(next);
  };

  const setTheme = (theme: ThemeMode) => {
    const next = { ...draft, theme };
    setDraft(next);
    void onSaveSettings(next);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Settings & Guardrails
          </h1>

          <div className="inline-flex rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-100 dark:bg-neutral-950 p-1">
            {THEME_MODES.map((m) => {
              const Icon = m.icon;
              const active = draft.theme === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => setTheme(m.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                    active
                      ? "bg-sky-600 text-white shadow-xs"
                      : "text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 text-sm">
          <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-4">
            <div>
              <div className="font-medium text-slate-900 dark:text-white">
                Minimize to Tray on Close
              </div>
              <div className="text-xs text-slate-500 dark:text-neutral-400">
                Keep running quietly in the system tray to save memory
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.minimize_to_tray_on_close}
              onChange={() => toggle("minimize_to_tray_on_close")}
              className="h-4 w-4 accent-sky-500"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-4">
            <div>
              <div className="font-medium text-slate-900 dark:text-white">
                Launch Minimized on Startup
              </div>
              <div className="text-xs text-slate-500 dark:text-neutral-400">
                Start silently in the system tray when you sign in
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.launch_minimized_on_startup}
              onChange={() => toggle("launch_minimized_on_startup")}
              className="h-4 w-4 accent-sky-500"
            />
          </label>

          <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-600 dark:text-neutral-300">Connection Port</span>
              <span className="font-mono text-sky-600 dark:text-sky-400">{draft.server_port}</span>
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                value={draft.server_port}
                onChange={(e) => setDraft({ ...draft, server_port: Number(e.target.value) })}
                className="flex-1 rounded-lg border border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <button
                onClick={() => void onSaveSettings(draft)}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-600 dark:text-neutral-300">Battery & Thermal Caps</span>
              <span className="font-mono text-amber-600 dark:text-amber-400">
                {draft.battery_cap_pct}% / {draft.thermal_cap_c}°C
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <input
                type="range"
                min={60}
                max={95}
                value={draft.battery_cap_pct}
                onChange={(e) => {
                  const next = { ...draft, battery_cap_pct: Number(e.target.value) };
                  setDraft(next);
                  void onSaveSettings(next);
                }}
                className="flex-1 accent-sky-500"
              />
              <input
                type="range"
                min={34}
                max={44}
                step={0.5}
                value={draft.thermal_cap_c}
                onChange={(e) => {
                  const next = { ...draft, thermal_cap_c: Number(e.target.value) };
                  setDraft(next);
                  void onSaveSettings(next);
                }}
                className="flex-1 accent-amber-500"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-4 space-y-2 md:col-span-2">
            <div className="flex justify-between text-xs">
              <span className="font-medium text-slate-900 dark:text-white">
                Watched Local Dev Ports
              </span>
              <span className="font-mono text-slate-500 dark:text-neutral-400">
                {(draft.watched_ports ?? []).length} ports
              </span>
            </div>
            <div className="flex gap-2">
              <input
                value={portsInput}
                onChange={(e) => setPortsInput(e.target.value)}
                placeholder="3000, 5173, 8080, 8000, 8765, 5432, 6379"
                className="flex-1 rounded-lg border border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
              />
              <button
                onClick={() => {
                  const parsed = Array.from(
                    new Set(
                      portsInput
                        .split(/[,\s]+/)
                        .map((s) => Number(s.trim()))
                        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535),
                    ),
                  ).slice(0, 12);
                  const next = { ...draft, watched_ports: parsed };
                  setDraft(next);
                  setPortsInput(parsed.join(", "));
                  void onSaveSettings(next);
                }}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                Save Ports
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-4 space-y-2.5 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-900 dark:text-white">
                OBS Studio & Docker Integrations
              </span>
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={draft.obs_enabled ?? true}
                    onChange={() => {
                      const next = { ...draft, obs_enabled: !(draft.obs_enabled ?? true) };
                      setDraft(next);
                      void onSaveSettings(next);
                    }}
                    className="h-3.5 w-3.5 accent-purple-500"
                  />
                  OBS Control
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={draft.docker_enabled ?? true}
                    onChange={() => {
                      const next = { ...draft, docker_enabled: !(draft.docker_enabled ?? true) };
                      setDraft(next);
                      void onSaveSettings(next);
                    }}
                    className="h-3.5 w-3.5 accent-sky-500"
                  />
                  Docker Status
                </label>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="number"
                value={draft.obs_ws_port ?? 4455}
                onChange={(e) =>
                  setDraft({ ...draft, obs_ws_port: Number(e.target.value) || 4455 })
                }
                placeholder="OBS Port (4455)"
                className="rounded-lg border border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="password"
                value={draft.obs_ws_password ?? ""}
                onChange={(e) => setDraft({ ...draft, obs_ws_password: e.target.value })}
                placeholder="OBS WebSocket Password (optional)"
                className="rounded-lg border border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <button
                onClick={() => void onSaveSettings(draft)}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                Save Integrations
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-500 dark:text-amber-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Paired Devices</h2>
        </div>

        {pairedDevices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-neutral-500">No paired phones stored.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950">
            {pairedDevices.map((dev) => (
              <div key={dev.device_id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-medium text-slate-900 dark:text-white">
                    {dev.device_name}{" "}
                    <span
                      className={`ml-2 rounded px-1.5 py-0.5 text-[10px] ${
                        dev.online
                          ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                          : "bg-slate-200 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400"
                      }`}
                    >
                      {dev.online ? "Online" : "Offline"}
                    </span>
                  </div>
                  <div className="font-mono text-slate-500 dark:text-neutral-500">{dev.device_id}</div>
                </div>
                <button
                  onClick={() => void onRevokeDevice(dev.device_id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600 dark:text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Revoke
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-emerald-500 dark:text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Network & Hardware Diagnostics
            </h2>
          </div>
          <button
            onClick={() => void onRunDiagnostics()}
            className="rounded-xl bg-slate-900 dark:bg-neutral-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-700 dark:hover:bg-neutral-700"
          >
            Run Health Check
          </button>
        </div>

        {diagnostics && (
          <div className="space-y-3 text-xs">
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3">
                <div className="text-slate-500 dark:text-neutral-400">Nearby Wi-Fi Discovery</div>
                <div className="mt-1 font-medium text-slate-900 dark:text-neutral-100">
                  {diagnostics.mdns_status}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3">
                <div className="text-slate-500 dark:text-neutral-400">USB ADB Binary</div>
                <div className="mt-1 font-medium text-slate-900 dark:text-neutral-100">
                  {diagnostics.adb_available
                    ? `Installed (${diagnostics.adb_devices.length} devices)`
                    : "Not found on PATH"}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3">
                <div className="text-slate-500 dark:text-neutral-400">Sensors</div>
                <div className="mt-1 font-medium text-slate-900 dark:text-neutral-100">
                  GPU: {diagnostics.nvml_available ? "Available" : "Unavailable"} • CPU Temp:{" "}
                  {diagnostics.cpu_temp_available ? "Available" : "N/A"}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {diagnostics.firewall_hints.map((hint) => (
                <div
                  key={hint.os}
                  className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3"
                >
                  <div className="min-w-0 pr-3">
                    <div className="font-medium text-slate-800 dark:text-neutral-200">{hint.os}</div>
                    <div className="truncate font-mono text-[11px] text-slate-500 dark:text-neutral-400">
                      {hint.command}
                    </div>
                  </div>
                  <button
                    onClick={() => void writeText(hint.command)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 dark:border-neutral-700 px-2.5 py-1 text-slate-700 dark:text-neutral-300 hover:bg-slate-200 dark:hover:bg-neutral-800"
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3 font-mono text-[11px] space-y-1">
          {logs.map((entry, idx) => (
            <div key={`${entry.timestamp_ms}-${idx}`} className="text-slate-600 dark:text-neutral-400">
              [{entry.level}] [{entry.source}] {entry.message}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
