import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Copy,
  Info,
  Trash2,
  X,
} from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { alerts, useAlertStore, type AlertLevel } from "../lib/alerts";

const LEVEL_STYLES: Record<
  AlertLevel,
  {
    icon: typeof CheckCircle2;
    border: string;
    stripe: string;
    iconColor: string;
    badgeBg: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    border: "border-emerald-500/35",
    stripe: "bg-emerald-500",
    iconColor: "text-emerald-500 dark:text-emerald-400",
    badgeBg: "bg-emerald-500/15",
  },
  error: {
    icon: AlertCircle,
    border: "border-red-500/40",
    stripe: "bg-red-500",
    iconColor: "text-red-500 dark:text-red-400",
    badgeBg: "bg-red-500/15",
  },
  warning: {
    icon: AlertTriangle,
    border: "border-amber-500/40",
    stripe: "bg-amber-500",
    iconColor: "text-amber-500 dark:text-amber-400",
    badgeBg: "bg-amber-500/15",
  },
  info: {
    icon: Info,
    border: "border-sky-500/35",
    stripe: "bg-sky-500",
    iconColor: "text-sky-500 dark:text-sky-400",
    badgeBg: "bg-sky-500/15",
  },
};

export function AlertHost() {
  const { toasts } = useAlertStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2.5"
    >
      {toasts.map((item) => {
        const meta = LEVEL_STYLES[item.level];
        const Icon = meta.icon;
        return (
          <div
            key={item.id}
            onMouseEnter={() => alerts.pause(item.id, true)}
            onMouseLeave={() => alerts.pause(item.id, false)}
            className={`db-alert-in pointer-events-auto relative overflow-hidden rounded-xl border ${meta.border} bg-white/95 dark:bg-neutral-900/95 shadow-xl backdrop-blur-md`}
          >
            <div className={`absolute inset-y-0 left-0 w-1 ${meta.stripe}`} />

            <div className="flex items-start gap-2.5 px-3.5 py-3 pl-4">
              <div className={`mt-0.5 rounded-lg p-1 ${meta.badgeBg}`}>
                <Icon className={`h-4 w-4 ${meta.iconColor}`} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </div>
                {item.message && (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-neutral-300 break-words">
                    {item.message}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1">
                {item.level === "error" && item.message && (
                  <button
                    onClick={() => void writeText(`${item.title}: ${item.message}`)}
                    title="Copy error details"
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 hover:text-slate-700 dark:hover:text-neutral-200"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => alerts.dismiss(item.id)}
                  title="Dismiss"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 hover:text-slate-700 dark:hover:text-neutral-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {item.durationMs > 0 && (
              <div className="h-0.5 w-full bg-slate-200/70 dark:bg-neutral-800">
                <div
                  className={`db-alert-bar h-full ${meta.stripe}`}
                  style={{
                    animationDuration: `${item.durationMs}ms`,
                    animationPlayState: item.paused ? "paused" : "running",
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AlertCenterButton() {
  const { history, unreadCount } = useAlertStore();
  const [open, setOpen] = useState(false);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) alerts.markAllRead();
  };

  return (
    <div className="relative">
      <button
        onClick={toggleOpen}
        className="flex w-full items-center justify-between rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900/60 px-3 py-2 text-xs text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-900"
      >
        <span className="inline-flex items-center gap-2 font-medium">
          <Bell className="h-3.5 w-3.5 text-sky-500" />
          Alerts
        </span>
        {unreadCount > 0 ? (
          <span className="rounded-full bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        ) : (
          <span className="text-[10px] text-slate-400 dark:text-neutral-500">
            {history.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute bottom-11 left-0 z-50 w-72 rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              Recent Alerts
            </span>
            <div className="flex items-center gap-1">
              {history.length > 0 && (
                <button
                  onClick={() => alerts.clearHistory()}
                  title="Clear alerts"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 hover:text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {history.length === 0 ? (
            <p className="py-4 text-center text-[11px] text-slate-500 dark:text-neutral-500">
              No recent notifications or errors.
            </p>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {history.map((item) => {
                const meta = LEVEL_STYLES[item.level];
                const Icon = meta.icon;
                const time = new Date(item.createdAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                });
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-neutral-100 truncate">
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${meta.iconColor}`} />
                        {item.title}
                      </span>
                      <span className="font-mono text-[9.5px] text-slate-400">{time}</span>
                    </div>
                    {item.message && (
                      <div className="mt-0.5 text-slate-600 dark:text-neutral-400 break-words">
                        {item.message}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
