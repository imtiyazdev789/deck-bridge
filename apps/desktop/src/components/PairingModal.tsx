import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Check, RefreshCw, X } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { PairingSessionInfo } from "@deckbridge/protocol";

interface PairingModalProps {
  session: PairingSessionInfo;
  onRefresh: () => void;
  onClose: () => void;
}

export function PairingModal({ session, onRefresh, onClose }: PairingModalProps) {
  const [remainingSec, setRemainingSec] = useState<number>(() =>
    Math.max(0, Math.ceil((session.expires_at_ms - Date.now()) / 1000)),
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => {
      const next = Math.max(0, Math.ceil((session.expires_at_ms - Date.now()) / 1000));
      setRemainingSec(next);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [session.expires_at_ms]);

  const copyValue = async (key: string, value: string) => {
    await writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const formattedPin = `${session.pin.slice(0, 3)} ${session.pin.slice(3)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Pair New Phone</h2>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              Scan this QR code in the DeckBridge Android app
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-800 hover:text-slate-900 dark:hover:text-white"
            aria-label="Close pairing modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center rounded-xl bg-slate-100 dark:bg-black p-6 border border-slate-200 dark:border-neutral-800">
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <QRCodeSVG value={session.qr_uri} size={184} level="M" />
          </div>

          <div className="mt-5 flex items-center gap-3">
            <span className="font-mono text-3xl font-bold tracking-widest text-sky-600 dark:text-sky-400">
              {formattedPin}
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2 text-xs">
            <span
              className={
                remainingSec > 15
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400 font-medium"
              }
            >
              {remainingSec > 0 ? `Expires in ${remainingSec}s` : "PIN expired"}
            </span>
            <button
              onClick={onRefresh}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-neutral-700 px-2 py-1 text-slate-700 dark:text-neutral-300 hover:bg-slate-200 dark:hover:bg-neutral-800"
            >
              <RefreshCw className="h-3 w-3" />
              New PIN
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-2 rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-neutral-400">Host & Port</span>
            <button
              onClick={() => copyValue("host", `${session.host_ip}:${session.port}`)}
              className="inline-flex items-center gap-1.5 font-mono text-slate-800 dark:text-neutral-200 hover:text-sky-600 dark:hover:text-sky-400"
            >
              {session.host_ip}:{session.port}
              {copiedKey === "host" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-neutral-400">Host Fingerprint</span>
            <button
              onClick={() => copyValue("fp", session.host_fp)}
              className="inline-flex items-center gap-1.5 font-mono text-slate-700 dark:text-neutral-300 hover:text-sky-600 dark:hover:text-sky-400"
            >
              {session.host_fp.slice(0, 12)}...
              {copiedKey === "fp" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
