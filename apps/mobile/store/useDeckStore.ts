import { create } from "zustand";
import type {
  AiUsageSummary,
  AndroidThermalStatus,
  AudioOutputDevice,
  ConnectionStatus,
  DeckLayout,
  DiskUsage,
  DockerContainerInfo,
  NowPlayingState,
  ObsStatus,
  PortStatus,
  ProcessSummary,
  TileState,
  ToastLevel,
} from "@deckbridge/protocol";
import {
  DEFAULT_PREFS,
  getCachedLayout,
  getPreferences,
  saveCachedLayout,
  savePreferences,
  type MobilePreferences,
} from "../storage/mmkv";
import type { StoredCredentials } from "../storage/auth";

interface ConnectionState {
  status: ConnectionStatus;
  errorDetail: string | null;
  rttMs: number | null;
  credentials: StoredCredentials | null;
  setCredentials: (creds: StoredCredentials | null) => void;
  setStatus: (status: ConnectionStatus, detail?: string) => void;
  setRttMs: (rtt: number) => void;
}

export const useConnectionStore = create<ConnectionState>((set) => ({
  status: "disconnected",
  errorDetail: null,
  rttMs: null,
  credentials: null,
  setCredentials: (credentials) => set({ credentials }),
  setStatus: (status, detail) => set({ status, errorDetail: detail ?? null }),
  setRttMs: (rttMs) => set({ rttMs }),
}));

export interface AppAlertItem {
  id: string;
  level: ToastLevel;
  title: string;
  body: string;
  createdAt: number;
  durationMs: number;
}

const ALERT_DURATIONS: Record<ToastLevel, number> = {
  success: 2800,
  info: 3200,
  warning: 4200,
  error: 5200,
};

let mobileAlertSeq = 0;

interface DeckState {
  layout: DeckLayout | null;
  tileStates: Record<string, TileState>;
  activePage: number;
  prefs: MobilePreferences;
  alerts: AppAlertItem[];
  setLayout: (layout: DeckLayout) => void;
  setTileStates: (states: TileState[]) => void;
  upsertTileState: (state: TileState) => void;
  setActivePage: (page: number) => void;
  stepPage: (delta: number) => void;
  updatePrefs: (patch: Partial<MobilePreferences>) => void;
  pushAlert: (alert: {
    title: string;
    body: string;
    level: ToastLevel;
    durationMs?: number;
  }) => void;
  dismissAlert: (id: string) => void;
  clearAlerts: () => void;
  showToast: (toast: { title: string; body: string; level: ToastLevel } | null) => void;
}

export const useDeckStore = create<DeckState>((set, get) => ({
  layout: getCachedLayout(),
  tileStates: {},
  activePage: 0,
  prefs: getPreferences(),
  alerts: [],
  setLayout: (layout) => {
    saveCachedLayout(layout);
    set((s) => ({
      layout,
      activePage: Math.min(s.activePage, Math.max(0, layout.pages.length - 1)),
    }));
  },
  setTileStates: (states) => {
    const map: Record<string, TileState> = {};
    for (const st of states) map[st.tile_id] = st;
    set({ tileStates: map });
  },
  upsertTileState: (state) =>
    set((s) => ({
      tileStates: { ...s.tileStates, [state.tile_id]: state },
    })),
  setActivePage: (activePage) => set({ activePage }),
  stepPage: (delta) =>
    set((s) => {
      const count = s.layout?.pages.length ?? 1;
      if (count <= 1) return s;
      const next = (s.activePage + delta + count) % count;
      return { activePage: next };
    }),
  updatePrefs: (patch) =>
    set((s) => {
      const next = { ...DEFAULT_PREFS, ...s.prefs, ...patch };
      savePreferences(next);
      return { prefs: next };
    }),
  pushAlert: (incoming) => {
    const now = Date.now();
    const current = get().alerts;
    if (
      current.some(
        (a) =>
          a.level === incoming.level &&
          a.title === incoming.title &&
          a.body === incoming.body &&
          now - a.createdAt < 1400,
      )
    ) {
      return;
    }
    mobileAlertSeq += 1;
    const id = `m-alert-${now}-${mobileAlertSeq}`;
    const durationMs = incoming.durationMs ?? ALERT_DURATIONS[incoming.level];
    const nextItem: AppAlertItem = {
      id,
      level: incoming.level,
      title: incoming.title,
      body: incoming.body,
      createdAt: now,
      durationMs,
    };
    set((s) => ({ alerts: [...s.alerts.slice(-2), nextItem] }));
    if (durationMs > 0) {
      setTimeout(() => {
        get().dismissAlert(id);
      }, durationMs);
    }
  },
  dismissAlert: (id) =>
    set((s) => ({
      alerts: s.alerts.filter((a) => a.id !== id),
    })),
  clearAlerts: () => set({ alerts: [] }),
  showToast: (toast) => {
    if (!toast) {
      get().clearAlerts();
      return;
    }
    get().pushAlert(toast);
  },
}));

export const mobileAlerts = {
  success: (title: string, body = "") =>
    useDeckStore.getState().pushAlert({ level: "success", title, body }),
  error: (title: string, body = "") =>
    useDeckStore.getState().pushAlert({ level: "error", title, body }),
  warning: (title: string, body = "") =>
    useDeckStore.getState().pushAlert({ level: "warning", title, body }),
  info: (title: string, body = "") =>
    useDeckStore.getState().pushAlert({ level: "info", title, body }),
};

interface TelemetryState {
  cpuLoadPct: number;
  cpuTempC: number | null;
  ramUsedMb: number;
  ramTotalMb: number;
  gpuLoadPct: number | null;
  gpuVramUsedMb: number | null;
  gpuVramTotalMb: number | null;
  gpuPowerWatts: number | null;
  gpuFanPct: number | null;
  gpuTempC: number | null;
  netRxKbps: number;
  netTxKbps: number;
  media: NowPlayingState | null;
  disks: DiskUsage[];
  topProcesses: ProcessSummary[];
  aiUsage: AiUsageSummary[];
  audioOutputs: AudioOutputDevice[];
  devPorts: PortStatus[];
  obs: ObsStatus | null;
  dockerContainers: DockerContainerInfo[];
  applyFast: (payload: {
    cpu_load_pct: number;
    cpu_temp_c: number | null;
    ram_used_mb: number;
    ram_total_mb: number;
    gpu_load_pct: number | null;
    gpu_vram_used_mb: number | null;
    gpu_vram_total_mb: number | null;
    gpu_power_watts: number | null;
    gpu_fan_pct: number | null;
    net_rx_kbps: number;
    net_tx_kbps: number;
    media: NowPlayingState | null;
  }) => void;
  applySlow: (payload: {
    gpu_temp_c: number | null;
    disks: DiskUsage[];
    top_processes: ProcessSummary[];
    ai_usage: AiUsageSummary[];
    audio_outputs: AudioOutputDevice[];
    dev_ports: PortStatus[];
    obs: ObsStatus | null;
    docker_containers: DockerContainerInfo[];
  }) => void;
}

export const useTelemetryStore = create<TelemetryState>((set) => ({
  cpuLoadPct: 0,
  cpuTempC: null,
  ramUsedMb: 0,
  ramTotalMb: 0,
  gpuLoadPct: null,
  gpuVramUsedMb: null,
  gpuVramTotalMb: null,
  gpuPowerWatts: null,
  gpuFanPct: null,
  gpuTempC: null,
  netRxKbps: 0,
  netTxKbps: 0,
  media: null,
  disks: [],
  topProcesses: [],
  aiUsage: [],
  audioOutputs: [],
  devPorts: [],
  obs: null,
  dockerContainers: [],
  applyFast: (p) =>
    set({
      cpuLoadPct: p.cpu_load_pct,
      cpuTempC: p.cpu_temp_c,
      ramUsedMb: p.ram_used_mb,
      ramTotalMb: p.ram_total_mb,
      gpuLoadPct: p.gpu_load_pct,
      gpuVramUsedMb: p.gpu_vram_used_mb,
      gpuVramTotalMb: p.gpu_vram_total_mb,
      gpuPowerWatts: p.gpu_power_watts,
      gpuFanPct: p.gpu_fan_pct,
      netRxKbps: p.net_rx_kbps,
      netTxKbps: p.net_tx_kbps,
      media: p.media,
    }),
  applySlow: (p) =>
    set({
      gpuTempC: p.gpu_temp_c,
      disks: p.disks,
      topProcesses: p.top_processes,
      aiUsage: p.ai_usage,
      audioOutputs: p.audio_outputs,
      devPorts: p.dev_ports,
      obs: p.obs,
      dockerContainers: p.docker_containers,
    }),
}));

interface HealthState {
  batteryPct: number;
  isCharging: boolean;
  tempCelsius: number | null;
  thermalStatus: AndroidThermalStatus | null;
  ambientLux: number | null;
  nightClockCooldownUntil: number;
  setDeviceHealth: (h: {
    batteryPct: number;
    isCharging: boolean;
    tempCelsius: number | null;
    thermalStatus: AndroidThermalStatus | null;
  }) => void;
  setAmbientLux: (lux: number) => void;
  dismissNightClock: (cooldownMs?: number) => void;
}

export const useHealthStore = create<HealthState>((set) => ({
  batteryPct: 100,
  isCharging: false,
  tempCelsius: null,
  thermalStatus: null,
  ambientLux: null,
  nightClockCooldownUntil: 0,
  setDeviceHealth: (h) => set(h),
  setAmbientLux: (ambientLux) => set({ ambientLux }),
  dismissNightClock: (cooldownMs = 5 * 60_000) =>
    set({ nightClockCooldownUntil: Date.now() + cooldownMs }),
}));

export interface ActiveApprovalPrompt {
  approvalId: string;
  source: string;
  title: string;
  detail: string;
  expiresAtMs: number;
}

interface ApprovalState {
  prompt: ActiveApprovalPrompt | null;
  setPrompt: (prompt: ActiveApprovalPrompt | null) => void;
}

export const useApprovalStore = create<ApprovalState>((set) => ({
  prompt: null,
  setPrompt: (prompt) => set({ prompt }),
}));
