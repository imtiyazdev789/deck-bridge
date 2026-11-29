import { useSyncExternalStore } from "react";

export type AlertLevel = "success" | "error" | "warning" | "info";

export interface AppAlert {
  id: string;
  level: AlertLevel;
  title: string;
  message?: string;
  createdAt: number;
  durationMs: number;
  paused: boolean;
}

interface AlertStoreSnapshot {
  toasts: AppAlert[];
  history: AppAlert[];
  unreadCount: number;
}

const DEFAULT_DURATIONS: Record<AlertLevel, number> = {
  success: 3200,
  info: 3400,
  warning: 4500,
  error: 6000,
};

let counter = 0;
let state: AlertStoreSnapshot = {
  toasts: [],
  history: [],
  unreadCount: 0,
};
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function scheduleDismiss(id: string, durationMs: number) {
  const existing = timers.get(id);
  if (existing) clearTimeout(existing);
  if (durationMs <= 0) return;
  const t = setTimeout(() => {
    dismissAlert(id);
  }, durationMs);
  timers.set(id, t);
}

export function pushAlert(
  level: AlertLevel,
  title: string,
  message?: string,
  durationMs?: number,
): string {
  const now = Date.now();
  const duplicate = state.toasts.find(
    (t) =>
      t.level === level &&
      t.title === title &&
      t.message === message &&
      now - t.createdAt < 1400,
  );
  if (duplicate) {
    return duplicate.id;
  }

  counter += 1;
  const id = `alert-${now}-${counter}`;
  const effectiveDuration = durationMs ?? DEFAULT_DURATIONS[level];
  const item: AppAlert = {
    id,
    level,
    title,
    message,
    createdAt: now,
    durationMs: effectiveDuration,
    paused: false,
  };

  const nextToasts = [...state.toasts, item];
  if (nextToasts.length > 4) {
    const evicted = nextToasts.shift();
    if (evicted) {
      const t = timers.get(evicted.id);
      if (t) {
        clearTimeout(t);
        timers.delete(evicted.id);
      }
    }
  }

  state = {
    toasts: nextToasts,
    history: [item, ...state.history].slice(0, 30),
    unreadCount: state.unreadCount + 1,
  };
  scheduleDismiss(id, effectiveDuration);
  emit();
  return id;
}

export function dismissAlert(id: string): void {
  const t = timers.get(id);
  if (t) {
    clearTimeout(t);
    timers.delete(id);
  }
  if (!state.toasts.some((a) => a.id === id)) return;
  state = {
    ...state,
    toasts: state.toasts.filter((a) => a.id !== id),
  };
  emit();
}

export function pauseAlert(id: string, paused: boolean): void {
  const target = state.toasts.find((a) => a.id === id);
  if (!target || target.paused === paused) return;

  if (paused) {
    const t = timers.get(id);
    if (t) {
      clearTimeout(t);
      timers.delete(id);
    }
  } else {
    scheduleDismiss(id, Math.max(1600, Math.round(target.durationMs * 0.55)));
  }

  state = {
    ...state,
    toasts: state.toasts.map((a) => (a.id === id ? { ...a, paused } : a)),
  };
  emit();
}

export function markAllAlertsRead(): void {
  if (state.unreadCount === 0) return;
  state = { ...state, unreadCount: 0 };
  emit();
}

export function clearAlertHistory(): void {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  state = { toasts: [], history: [], unreadCount: 0 };
  emit();
}

export const alerts = {
  success: (title: string, message?: string) => pushAlert("success", title, message),
  error: (title: string, message?: string) => pushAlert("error", title, message),
  warning: (title: string, message?: string) => pushAlert("warning", title, message),
  info: (title: string, message?: string) => pushAlert("info", title, message),
  dismiss: dismissAlert,
  pause: pauseAlert,
  markAllRead: markAllAlertsRead,
  clearHistory: clearAlertHistory,
};

export function useAlertStore(): AlertStoreSnapshot {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

export function formatAlertError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}
