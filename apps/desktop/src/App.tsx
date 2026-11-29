import { useCallback, useEffect, useState } from "react";
import { LayoutGrid, Moon, PlugZap, Settings, Sun, Wifi } from "lucide-react";
import type {
  ActionDefinition,
  AppSettings,
  AppSnapshot,
  DeckLayout,
  DiagnosticsReport,
  PairingSessionInfo,
  ThemeMode,
} from "@deckbridge/protocol";
import { commands, events } from "./lib/bindings";
import { alerts, formatAlertError } from "./lib/alerts";
import { AlertCenterButton, AlertHost } from "./components/AlertHost";
import { DesktopSplash } from "./components/DesktopSplash";
import { PairingModal } from "./components/PairingModal";
import { ConnectView } from "./views/ConnectView";
import { StudioView } from "./views/StudioView";
import { ActionsView } from "./views/ActionsView";
import { SettingsView } from "./views/SettingsView";

type TabId = "connect" | "studio" | "actions" | "settings";

function applyThemeToRoot(mode: ThemeMode) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "system" ? prefersDark : mode === "dark";
  document.documentElement.classList.toggle("dark", isDark);
}

export default function App() {
  const [tab, setTab] = useState<TabId>("connect");
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [pairingModal, setPairingModal] = useState<PairingSessionInfo | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [splashMinDone, setSplashMinDone] = useState(false);
  const [splashFading, setSplashFading] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setSplashMinDone(true), 1000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!splashVisible || !snapshot || !splashMinDone || error) return;
    setSplashFading(true);
    const t = setTimeout(() => setSplashVisible(false), 300);
    return () => clearTimeout(t);
  }, [splashVisible, snapshot, splashMinDone, error]);

  const skipSplash = () => {
    if (!snapshot) return;
    setSplashFading(true);
    setTimeout(() => setSplashVisible(false), 180);
  };

  const hydrate = useCallback(async () => {
    try {
      const snap = await commands.getAppSnapshot();
      setSnapshot(snap);
      applyThemeToRoot(snap.settings.theme);
      if (snap.active_pairing) {
        setPairingModal(snap.active_pairing);
      }
    } catch (err) {
      setError(String(err));
    }
  }, []);

  useEffect(() => {
    const mode = snapshot?.settings.theme ?? "dark";
    applyThemeToRoot(mode);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyThemeToRoot(mode);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [snapshot?.settings.theme]);

  useEffect(() => {
    void hydrate();

    const unlistenPromises = [
      events.serverStatusChangedEvent.listen((e) => {
        setSnapshot((prev) => (prev ? { ...prev, server: e.payload } : prev));
      }),
      events.deviceHealthUpdatedEvent.listen((e) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          const rest = prev.connected_health.filter(
            (d) => d.device_id !== e.payload.device_id,
          );
          return { ...prev, connected_health: [...rest, e.payload] };
        });
      }),
      events.pairingCompletedEvent.listen((e) => {
        setPairingModal(null);
        alerts.success("Device Paired", `${e.payload.device_name} is ready`);
        void hydrate();
      }),
      events.diagnosticsLogEvent.listen((e) => {
        if (e.payload.level === "error") {
          alerts.error(`Host Alert (${e.payload.source})`, e.payload.message);
        }
        setSnapshot((prev) =>
          prev ? { ...prev, logs: [e.payload, ...prev.logs].slice(0, 100) } : prev,
        );
      }),
    ];

    if (window.location.hash === "#/pair") {
      void commands.beginPairing().then(setPairingModal).catch(() => {});
    }

    return () => {
      for (const p of unlistenPromises) {
        void p.then((unlisten) => unlisten());
      }
    };
  }, [hydrate]);

  if (!snapshot) {
    return <DesktopSplash ready={false} fadingOut={false} error={error} onSkip={() => {}} />;
  }

  const navItems: { id: TabId; label: string; icon: typeof Wifi }[] = [
    { id: "connect", label: "Connect", icon: Wifi },
    { id: "studio", label: "Deck Studio", icon: LayoutGrid },
    { id: "actions", label: "Actions", icon: PlugZap },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const beginPairing = async () => {
    try {
      const info = await commands.beginPairing();
      setPairingModal(info);
      alerts.info("Pairing Active", "Scan QR code or enter PIN on your phone");
    } catch (err) {
      alerts.error("Pairing Failed", formatAlertError(err));
    }
  };

  const quickToggleTheme = async () => {
    try {
      const nextTheme: ThemeMode = snapshot.settings.theme === "dark" ? "light" : "dark";
      const updated = await commands.updateSettings({ ...snapshot.settings, theme: nextTheme });
      setSnapshot((prev) => (prev ? { ...prev, settings: updated } : prev));
    } catch (err) {
      alerts.error("Theme Update Failed", formatAlertError(err));
    }
  };

  return (
    <div className="relative flex h-screen bg-slate-50 text-slate-900 dark:bg-neutral-950 dark:text-neutral-100 transition-colors">
      <AlertHost />
      {splashVisible && (
        <DesktopSplash
          ready
          fadingOut={splashFading}
          error={error}
          onSkip={skipSplash}
        />
      )}
      <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
        <div>
          <div className="mb-6 flex items-center justify-between px-2">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.png"
                alt="DeckBridge logo"
                className="h-8 w-8 rounded-lg border border-sky-500/30 object-cover"
              />
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">DeckBridge</div>
                <div className="text-[11px] text-slate-400 dark:text-neutral-500">v2.0 Desktop</div>
              </div>
            </div>
            <button
              onClick={() => void quickToggleTheme()}
              title="Toggle Dark / Light Mode"
              className="rounded-lg p-1.5 text-slate-500 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-900"
            >
              {snapshot.settings.theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                    active
                      ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30"
                      : "text-slate-600 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-900 hover:text-slate-900 dark:hover:text-neutral-200"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900/60 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-neutral-400">Status</span>
            <span
              className={
                snapshot.server.state === "connected"
                  ? "text-emerald-600 dark:text-emerald-400 font-medium"
                  : snapshot.server.state === "listening"
                    ? "text-amber-600 dark:text-amber-400 font-medium"
                    : "text-slate-500 dark:text-neutral-500"
              }
            >
              {snapshot.server.state}
            </span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-neutral-500">
            Port :{snapshot.server.port} • {snapshot.server.connected_count} online
          </div>
          <div className="mt-2.5">
            <AlertCenterButton />
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6">
        {tab === "connect" && (
          <ConnectView
            server={snapshot.server}
            connectedHealth={snapshot.connected_health}
            logs={snapshot.logs}
            onStartServer={() => {
              void commands
                .startServer(snapshot.settings.server_port)
                .then(() => {
                  alerts.success(
                    "Bridge Server Started",
                    `Listening on port ${snapshot.settings.server_port}`,
                  );
                  return hydrate();
                })
                .catch((err) => alerts.error("Failed to Start Server", formatAlertError(err)));
            }}
            onStopServer={() => {
              void commands
                .stopServer()
                .then(() => {
                  alerts.info("Bridge Server Stopped");
                  return hydrate();
                })
                .catch((err) => alerts.error("Failed to Stop Server", formatAlertError(err)));
            }}
            onBeginPairing={() => void beginPairing()}
            onToggleAdb={(enabled) => {
              void commands
                .toggleAdbTunnel(enabled)
                .then(() => {
                  alerts.success(
                    enabled ? "USB Cable Tunnel Enabled" : "USB Cable Tunnel Disabled",
                  );
                  return hydrate();
                })
                .catch((err) => alerts.error("USB Tunnel Error", formatAlertError(err)));
            }}
            onRevokeDevice={(id) => {
              void commands
                .revokeDevice(id)
                .then(() => {
                  alerts.warning("Device Revoked", "Removed paired device access");
                  return hydrate();
                })
                .catch((err) => alerts.error("Revoke Failed", formatAlertError(err)));
            }}
          />
        )}

        {tab === "studio" && (
          <StudioView
            committedLayout={snapshot.layout.committed}
            draftLayout={snapshot.layout.draft}
            actions={snapshot.actions}
            onSaveDraft={(layout: DeckLayout) => {
              void commands
                .saveLayoutDraft(layout)
                .catch((err) => alerts.error("Draft Save Failed", formatAlertError(err)));
            }}
            onPublish={(layout: DeckLayout) => {
              void commands
                .publishLayout(layout)
                .then(() => {
                  alerts.success("Layout Published", "Synced active deck to connected phones");
                  return hydrate();
                })
                .catch((err) => alerts.error("Publish Failed", formatAlertError(err)));
            }}
          />
        )}

        {tab === "actions" && (
          <ActionsView
            actions={snapshot.actions}
            webhook={snapshot.webhook}
            settings={snapshot.settings}
            onUpsertAction={async (action: ActionDefinition) => {
              try {
                await commands.upsertAction(action);
                alerts.success("Action Saved", action.label);
                await hydrate();
              } catch (err) {
                alerts.error("Save Action Failed", formatAlertError(err));
              }
            }}
            onDeleteAction={async (id: string) => {
              try {
                await commands.deleteAction(id);
                alerts.info("Action Deleted", id);
                await hydrate();
              } catch (err) {
                alerts.error("Delete Action Failed", formatAlertError(err));
              }
            }}
            onTestAction={async (id: string) => {
              try {
                const res = await commands.testAction(id, null);
                if (res.ok) {
                  alerts.success(`Test Passed · ${id}`, res.message);
                } else {
                  alerts.error(`Test Failed · ${id}`, res.message);
                }
                return res;
              } catch (err) {
                const msg = formatAlertError(err);
                alerts.error(`Test Error · ${id}`, msg);
                return { ok: false, message: msg, exit_code: null };
              }
            }}
            onUpdateSettings={async (next: AppSettings) => {
              try {
                await commands.updateSettings(next);
                alerts.success("Settings Saved");
                await hydrate();
              } catch (err) {
                alerts.error("Settings Save Failed", formatAlertError(err));
              }
            }}
            onRegenerateWebhookSecret={async () => {
              try {
                await commands.regenerateWebhookSecret();
                alerts.warning("Webhook Secret Rotated", "Update existing scripts with the new secret");
                await hydrate();
              } catch (err) {
                alerts.error("Secret Rotation Failed", formatAlertError(err));
              }
            }}
          />
        )}

        {tab === "settings" && (
          <SettingsView
            settings={snapshot.settings}
            pairedDevices={snapshot.paired_devices}
            diagnostics={diagnostics}
            logs={snapshot.logs}
            onSaveSettings={async (next: AppSettings) => {
              try {
                await commands.updateSettings(next);
                alerts.success("Settings Applied");
                await hydrate();
              } catch (err) {
                alerts.error("Failed to Save Settings", formatAlertError(err));
              }
            }}
            onRevokeDevice={async (id: string) => {
              try {
                await commands.revokeDevice(id);
                alerts.warning("Device Revoked", id);
                await hydrate();
              } catch (err) {
                alerts.error("Failed to Revoke Device", formatAlertError(err));
              }
            }}
            onRunDiagnostics={async () => {
              try {
                const report = await commands.runNetworkDiagnostics();
                setDiagnostics(report);
                alerts.info(
                  "Health Check Complete",
                  `${report.lan_ips.length} LAN IP(s) detected · ${report.mdns_status}`,
                );
              } catch (err) {
                alerts.error("Health Check Failed", formatAlertError(err));
              }
            }}
          />
        )}
      </main>

      {pairingModal && (
        <PairingModal
          session={pairingModal}
          onRefresh={() => void beginPairing()}
          onClose={() => {
            void commands.cancelPairing();
            setPairingModal(null);
          }}
        />
      )}
    </div>
  );
}
