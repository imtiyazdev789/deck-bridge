import { useState } from "react";
import { Copy, Play, Plus, RefreshCw, Terminal, Trash2 } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type {
  ActionDefinition,
  ActionTestResult,
  AppSettings,
  WebhookConfigView,
} from "@deckbridge/protocol";

interface ActionsViewProps {
  actions: ActionDefinition[];
  webhook: WebhookConfigView;
  settings: AppSettings;
  onUpsertAction: (action: ActionDefinition) => Promise<void>;
  onDeleteAction: (id: string) => Promise<void>;
  onTestAction: (id: string) => Promise<ActionTestResult>;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onRegenerateWebhookSecret: () => Promise<void>;
}

export function ActionsView({
  actions,
  webhook,
  settings,
  onUpsertAction,
  onDeleteAction,
  onTestAction,
  onUpdateSettings,
  onRegenerateWebhookSecret,
}: ActionsViewProps) {
  const [label, setLabel] = useState("");
  const [kindType, setKindType] = useState<
    "launch_app" | "launch_url" | "run_script" | "clipboard_copy"
  >("launch_app");
  const [target, setTarget] = useState("");
  const [argsText, setArgsText] = useState("");
  const [testBanner, setTestBanner] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !target.trim()) return;
    const id = `custom.${label.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    const args = argsText
      .split(" ")
      .map((s) => s.trim())
      .filter(Boolean);

    const def: ActionDefinition =
      kindType === "launch_url"
        ? { id, label: label.trim(), kind: { type: "launch_url", url: target.trim() } }
        : kindType === "clipboard_copy"
          ? { id, label: label.trim(), kind: { type: "clipboard_copy", text: target } }
          : kindType === "run_script"
            ? {
                id,
                label: label.trim(),
                kind: {
                  type: "run_script",
                  executable: target.trim(),
                  args,
                  working_dir: null,
                  report_exit_code: true,
                },
              }
            : {
                id,
                label: label.trim(),
                kind: {
                  type: "launch_app",
                  executable: target.trim(),
                  args,
                  working_dir: null,
                },
              };

    await onUpsertAction(def);
    setLabel("");
    setTarget("");
    setArgsText("");
  };

  const runTest = async (id: string) => {
    const res = await onTestAction(id);
    setTestBanner(`${id}: ${res.ok ? "OK" : "Error"} — ${res.message}`);
  };

  const curlSnippet = `curl -X POST http://127.0.0.1:${webhook.port}/hook/approval -H "Content-Type: application/json" -H "X-DeckBridge-Secret: ${webhook.secret}" -d "{\\"source\\":\\"cli\\",\\"title\\":\\"Allow deployment?\\",\\"detail\\":\\"cargo test --workspace\\"}"`;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-6 space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Actions & Integrations
          </h1>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            Mobile taps can only invoke allowlisted actions defined here (zero shell execution).
          </p>
        </div>

        {testBanner && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2 text-xs text-sky-700 dark:text-sky-300">
            {testBanner}
          </div>
        )}

        <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 md:grid-cols-4">
          <input
            placeholder="Action Name (e.g. Open VS Code)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          />
          <select
            value={kindType}
            onChange={(e) =>
              setKindType(
                e.target.value as "launch_app" | "launch_url" | "run_script" | "clipboard_copy",
              )
            }
            className="rounded-xl border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          >
            <option value="launch_app">Desktop Application</option>
            <option value="launch_url">HTTPS URL</option>
            <option value="run_script">Local Script (Direct Spawn)</option>
            <option value="clipboard_copy">Clipboard Snippet</option>
          </select>
          <input
            placeholder={
              kindType === "launch_url"
                ? "https://localhost:3000"
                : kindType === "clipboard_copy"
                  ? "Text or command to copy to PC"
                  : "Executable path"
            }
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          />
          <div className="flex gap-2">
            <input
              placeholder="Fixed args (optional)"
              value={argsText}
              onChange={(e) => setArgsText(e.target.value)}
              disabled={kindType === "launch_url" || kindType === "clipboard_copy"}
              className="flex-1 rounded-xl border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-3 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-40"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
        </form>

        <div className="divide-y divide-slate-200 dark:divide-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950">
          {actions.map((act) => (
            <div key={act.id} className="flex items-center justify-between px-4 py-3 text-xs">
              <div>
                <div className="font-medium text-slate-900 dark:text-white">{act.label}</div>
                <div className="font-mono text-slate-500 dark:text-neutral-500">
                  {act.id} • {act.kind.type}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void runTest(act.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-neutral-700 px-2.5 py-1 text-slate-700 dark:text-neutral-300 hover:bg-slate-200 dark:hover:bg-neutral-800"
                >
                  <Play className="h-3 w-3" />
                  Test
                </button>
                {!act.id.startsWith("system.") && (
                  <button
                    onClick={() => void onDeleteAction(act.id)}
                    className="rounded-lg border border-red-500/30 p-1.5 text-red-500 dark:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Terminal className="h-5 w-5 text-sky-500 dark:text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Loopback Developer & AI Approval Webhook (127.0.0.1:{webhook.port})
              </h2>
              <p className="text-xs text-slate-500 dark:text-neutral-400">
                Unreachable from LAN. Lets local scripts and AI agents push Allow/Deny prompts to your phone.
              </p>
            </div>
          </div>

          <button
            onClick={() =>
              void onUpdateSettings({ ...settings, webhook_enabled: !settings.webhook_enabled })
            }
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
              settings.webhook_enabled
                ? "bg-emerald-600 text-white"
                : "border border-slate-300 dark:border-neutral-700 bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300"
            }`}
          >
            {settings.webhook_enabled ? "Enabled" : "Disabled"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-neutral-400">Secret Header:</span>
          <code className="rounded bg-slate-100 dark:bg-neutral-950 px-2.5 py-1 font-mono text-sky-700 dark:text-sky-300 border border-slate-200 dark:border-neutral-800">
            {webhook.secret}
          </code>
          <button
            onClick={() => void writeText(webhook.secret)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-neutral-700 px-2.5 py-1 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800"
          >
            <Copy className="h-3 w-3" />
            Copy Secret
          </button>
          <button
            onClick={() => void onRegenerateWebhookSecret()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-neutral-700 px-2.5 py-1 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800"
          >
            <RefreshCw className="h-3 w-3" />
            Rotate
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-neutral-400">
            <span>Test Approval Request Snippet</span>
            <button
              onClick={() => void writeText(curlSnippet)}
              className="text-sky-600 dark:text-sky-400 hover:underline"
            >
              Copy curl
            </button>
          </div>
          <pre className="overflow-x-auto font-mono text-[11px] text-slate-700 dark:text-neutral-300">
            {curlSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
}
