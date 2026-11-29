interface DesktopSplashProps {
  ready: boolean;
  fadingOut: boolean;
  error: string | null;
  onSkip: () => void;
}

export function DesktopSplash({ ready, fadingOut, error, onSkip }: DesktopSplashProps) {
  return (
    <div
      onClick={onSkip}
      role="presentation"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 text-white transition-all duration-300 ${
        fadingOut ? "opacity-0 scale-[1.03] pointer-events-none" : "opacity-100 scale-100"
      }`}
    >
      <div className="db-splash-pop flex flex-col items-center text-center px-6">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <span className="db-splash-ring absolute inset-0 rounded-3xl border border-sky-400/50 bg-sky-500/10" />
          <span className="db-splash-ring-delay absolute inset-0 rounded-3xl border border-emerald-400/40 bg-emerald-500/5" />
          <img
            src="/logo.png"
            alt="DeckBridge"
            className="relative h-20 w-20 rounded-2xl border border-sky-400/40 shadow-2xl shadow-sky-500/20 object-cover"
          />
        </div>

        <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">DeckBridge</h1>
        <p className="mt-1 text-xs font-medium tracking-wide text-slate-400">
          Desktop Companion & Control Studio
        </p>

        <div className="mt-5 h-1 w-44 overflow-hidden rounded-full bg-slate-800">
          <div className="db-splash-shimmer h-full w-20 rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400" />
        </div>

        <p className="mt-3 text-[11px] font-medium text-slate-400">
          {error
            ? `Initialization error: ${error}`
            : ready
              ? "Workspace ready"
              : "Starting local bridge..."}
        </p>
      </div>
    </div>
  );
}
