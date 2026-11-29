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
      events.pairingCompletedEvent.listen(() => {
        setPairingModal(null);
        void hydrate();
      }),
      events.diagnosticsLogEvent.listen((e) => {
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
    const info = await commands.beginPairing();
    setPairingModal(info);
  };

  const quickToggleTheme = async () => {
    const nextTheme: ThemeMode = snapshot.settings.theme === "dark" ? "light" : "dark";
    const updated = await commands.updateSettings({ ...snapshot.settings, theme: nextTheme });
    setSnapshot((prev) => (prev ? { ...prev, settings: updated } : prev));
  };

  return (
    <div className="relative flex h-screen bg-slate-50 text-slate-900 dark:bg-neutral-950 dark:text-neutral-100 transition-colors">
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
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6">
        {tab === "connect" && (
          <ConnectView
            server={snapshot.server}
            connectedHealth={snapshot.connected_health}
            logs={snapshot.logs}
            onStartServer={() => {
              void commands.startServer(snapshot.settings.server_port).then(() => hydrate());
            }}
            onStopServer={() => {
              void commands.stopServer().then(() => hydrate());
            }}
            onBeginPairing={() => void beginPairing()}
            onToggleAdb={(enabled) => {
              void commands.toggleAdbTunnel(enabled).then(() => hydrate());
            }}
            onRevokeDevice={(id) => {
              void commands.revokeDevice(id).then(() => hydrate());
            }}
          />
        )}

        {tab === "studio" && (
          <StudioView
            committedLayout={snapshot.layout.committed}
            draftLayout={snapshot.layout.draft}
            actions={snapshot.actions}
            onSaveDraft={(layout: DeckLayout) => {
              void commands.saveLayoutDraft(layout);
            }}
            onPublish={(layout: DeckLayout) => {
              void commands.publishLayout(layout).then(() => hydrate());
            }}
          />
        )}

        {tab === "actions" && (
          <ActionsView
            actions={snapshot.actions}
            webhook={snapshot.webhook}
            settings={snapshot.settings}
            onUpsertAction={async (action: ActionDefinition) => {
              await commands.upsertAction(action);
              await hydrate();
            }}
            onDeleteAction={async (id: string) => {
              await commands.deleteAction(id);
              await hydrate();
            }}
            onTestAction={(id: string) => commands.testAction(id, null)}
            onUpdateSettings={async (next: AppSettings) => {
              await commands.updateSettings(next);
              await hydrate();
            }}
            onRegenerateWebhookSecret={async () => {
              await commands.regenerateWebhookSecret();
              await hydrate();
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
              await commands.updateSettings(next);
              await hydrate();
            }}
            onRevokeDevice={async (id: string) => {
              await commands.revokeDevice(id);
              await hydrate();
            }}
            onRunDiagnostics={async () => {
              const report = await commands.runNetworkDiagnostics();
              setDiagnostics(report);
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
