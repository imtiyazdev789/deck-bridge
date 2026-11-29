import { useEffect, useState } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import type {
  ActionDefinition,
  DeckLayout,
  DeckOrientation,
  DeckTile,
  WidgetKind,
} from "@deckbridge/protocol";

interface StudioViewProps {
  committedLayout: DeckLayout;
  draftLayout: DeckLayout | null;
  actions: ActionDefinition[];
  onSaveDraft: (layout: DeckLayout) => void;
  onPublish: (layout: DeckLayout) => void;
}

type PaletteCategory = "all" | "control" | "system" | "ai" | "clock" | "fun";

interface PalettePreset {
  id: string;
  kind: WidgetKind;
  category: Exclude<PaletteCategory, "all">;
  label: string;
  tileLabel: string;
  description: string;
  defaultAccent: string;
  defaultIcon: string;
  defaultActionId?: string | null;
  defaultColSpan?: number;
}

const WIDGET_PALETTE: PalettePreset[] = [
  // Sliders & Controls
  {
    id: "preset-volume-slider",
    kind: "volume_slider",
    category: "control",
    label: "Volume Slider",
    tileLabel: "Volume",
    description: "Slide to control PC volume + mute",
    defaultAccent: "#14B8A6",
    defaultIcon: "volume-2",
    defaultActionId: "system.volume_set",
  },
  {
    id: "preset-brightness-slider",
    kind: "brightness_slider",
    category: "control",
    label: "Screen Brightness",
    tileLabel: "Brightness",
    description: "Slide to dim or brighten phone screen",
    defaultAccent: "#FBBF24",
    defaultIcon: "sun",
  },
  {
    id: "preset-media",
    kind: "media_controller",
    category: "control",
    label: "Media Controls",
    tileLabel: "Media",
    description: "Track info, scrub bar & playback controls",
    defaultAccent: "#EC4899",
    defaultIcon: "music",
    defaultActionId: "system.media_play_pause",
    defaultColSpan: 2,
  },
  {
    id: "preset-now-playing",
    kind: "now_playing",
    category: "control",
    label: "Now Playing",
    tileLabel: "Now Playing",
    description: "Live track title, player app & timeline scrub",
    defaultAccent: "#EC4899",
    defaultIcon: "music",
    defaultActionId: "system.media_play_pause",
    defaultColSpan: 2,
  },
  {
    id: "preset-mic-mute",
    kind: "toggle_button",
    category: "control",
    label: "Mic Mute Toggle",
    tileLabel: "Mic Mute",
    description: "Pre-wired toggle with live LED badge",
    defaultAccent: "#EF4444",
    defaultIcon: "mic-off",
    defaultActionId: "system.mic_mute",
  },
  {
    id: "preset-master-mute",
    kind: "toggle_button",
    category: "control",
    label: "Master Mute Toggle",
    tileLabel: "Mute Audio",
    description: "1-tap PC master audio mute toggle",
    defaultAccent: "#F59E0B",
    defaultIcon: "volume-x",
    defaultActionId: "system.mute",
  },
  {
    id: "preset-play-pause",
    kind: "action_button",
    category: "control",
    label: "Play / Pause Key",
    tileLabel: "Play / Pause",
    description: "1-tap media play/pause trigger",
    defaultAccent: "#EC4899",
    defaultIcon: "play",
    defaultActionId: "system.media_play_pause",
  },
  {
    id: "preset-next-track",
    kind: "action_button",
    category: "control",
    label: "Next Track Key",
    tileLabel: "Next Track",
    description: "Skip to next track on PC",
    defaultAccent: "#A855F7",
    defaultIcon: "skip-forward",
    defaultActionId: "system.media_next",
  },
  {
    id: "preset-lock-screen",
    kind: "action_button",
    category: "control",
    label: "Lock PC Screen",
    tileLabel: "Lock PC",
    description: "Lock your workstation screen immediately",
    defaultAccent: "#F59E0B",
    defaultIcon: "lock",
    defaultActionId: "system.lock_screen",
  },
  {
    id: "preset-audio-output",
    kind: "audio_output_switcher",
    category: "control",
    label: "Audio Output Switcher",
    tileLabel: "Audio Out",
    description: "Switch between Speakers & Headphones in 1 tap",
    defaultAccent: "#14B8A6",
    defaultIcon: "volume-2",
    defaultActionId: "system.audio_output_set",
    defaultColSpan: 2,
  },
  {
    id: "preset-clipboard-snippet",
    kind: "clipboard_snippet",
    category: "control",
    label: "Clipboard Snippet",
    tileLabel: "Clipboard",
    description: "Send text or commands straight to PC clipboard",
    defaultAccent: "#38BDF8",
    defaultIcon: "copy",
    defaultActionId: "system.clipboard_copy",
  },
  {
    id: "preset-obs-controller",
    kind: "obs_controller",
    category: "control",
    label: "OBS Studio",
    tileLabel: "OBS Studio",
    description: "Switch scenes, toggle live stream & recording",
    defaultAccent: "#A855F7",
    defaultIcon: "video",
    defaultActionId: "system.obs_control",
    defaultColSpan: 2,
  },
  {
    id: "preset-action-button",
    kind: "action_button",
    category: "control",
    label: "Custom Action",
    tileLabel: "Action",
    description: "Bind any allowlisted app, URL or script",
    defaultAccent: "#38BDF8",
    defaultIcon: "zap",
  },
  {
    id: "preset-toggle-button",
    kind: "toggle_button",
    category: "control",
    label: "Custom Toggle",
    tileLabel: "Toggle",
    description: "Stateful toggle tile with LED status",
    defaultAccent: "#EF4444",
    defaultIcon: "rocket",
  },

  // System & Telemetry
  {
    id: "preset-system-overview",
    kind: "system_overview",
    category: "system",
    label: "PC Health Overview",
    tileLabel: "PC Overview",
    description: "CPU, RAM, GPU & Network in one card",
    defaultAccent: "#38BDF8",
    defaultIcon: "activity",
    defaultColSpan: 2,
  },
  {
    id: "preset-cpu-gauge",
    kind: "cpu_gauge",
    category: "system",
    label: "CPU Gauge",
    tileLabel: "CPU",
    description: "Live CPU % radial ring & core temp",
    defaultAccent: "#38BDF8",
    defaultIcon: "cpu",
  },
  {
    id: "preset-ram-gauge",
    kind: "ram_gauge",
    category: "system",
    label: "RAM Gauge",
    tileLabel: "Memory",
    description: "RAM used vs total radial meter",
    defaultAccent: "#A855F7",
    defaultIcon: "memory-stick",
  },
  {
    id: "preset-gpu-gauge",
    kind: "gpu_gauge",
    category: "system",
    label: "GPU Gauge",
    tileLabel: "GPU",
    description: "GPU utilization, VRAM, power watts & fan %",
    defaultAccent: "#22C55E",
    defaultIcon: "gauge",
  },
  {
    id: "preset-network-meter",
    kind: "network_meter",
    category: "system",
    label: "Network Meter",
    tileLabel: "Network",
    description: "Download & upload live throughput bars",
    defaultAccent: "#F59E0B",
    defaultIcon: "activity",
  },
  {
    id: "preset-disk-list",
    kind: "disk_list",
    category: "system",
    label: "Disk Usage",
    tileLabel: "Storage",
    description: "Volume utilization capacity bars",
    defaultAccent: "#60A5FA",
    defaultIcon: "hard-drive",
  },
  {
    id: "preset-process-killer",
    kind: "process_killer",
    category: "system",
    label: "Process Killer",
    tileLabel: "Top Processes",
    description: "Inspect & terminate heavy tasks",
    defaultAccent: "#F87171",
    defaultIcon: "skull",
    defaultActionId: "system.process_kill",
  },
  {
    id: "preset-battery-health",
    kind: "battery_health",
    category: "system",
    label: "Phone Battery & Lux",
    tileLabel: "Device Health",
    description: "Battery %, temp °C & room light sensor",
    defaultAccent: "#22C55E",
    defaultIcon: "battery",
  },

  // AI & Coding Assistants
  {
    id: "preset-claude-usage",
    kind: "claude_usage",
    category: "ai",
    label: "Claude Usage",
    tileLabel: "Claude",
    description: "Rolling 5h tokens, turns, model & reset status",
    defaultAccent: "#FB923C",
    defaultIcon: "sparkles",
    defaultColSpan: 2,
  },
  {
    id: "preset-codex-usage",
    kind: "codex_usage",
    category: "ai",
    label: "Codex Usage",
    tileLabel: "Codex",
    description: "5h token usage, context % & quota status",
    defaultAccent: "#22C55E",
    defaultIcon: "terminal",
    defaultColSpan: 2,
  },
  {
    id: "preset-port-monitor",
    kind: "port_monitor",
    category: "ai",
    label: "Local Dev Ports",
    tileLabel: "Dev Ports",
    description: "Live local server port status (3000, 5173, 8080)",
    defaultAccent: "#22C55E",
    defaultIcon: "globe",
    defaultColSpan: 2,
  },
  {
    id: "preset-docker-monitor",
    kind: "docker_monitor",
    category: "ai",
    label: "Docker Containers",
    tileLabel: "Docker",
    description: "Monitor & start/stop local containers",
    defaultAccent: "#38BDF8",
    defaultIcon: "terminal",
    defaultActionId: "system.docker_control",
    defaultColSpan: 2,
  },

  // Clocks & Focus
  {
    id: "preset-analog-clock",
    kind: "analog_clock",
    category: "clock",
    label: "Analog Desk Clock",
    tileLabel: "Desk Clock",
    description: "Live ticking analog dial + digital clock",
    defaultAccent: "#38BDF8",
    defaultIcon: "clock",
  },
  {
    id: "preset-clock-badge",
    kind: "clock_badge",
    category: "clock",
    label: "Compact Clock",
    tileLabel: "Clock",
    description: "Crisp time, date & mini dial badge",
    defaultAccent: "#94A3B8",
    defaultIcon: "clock",
  },
  {
    id: "preset-pomodoro",
    kind: "pomodoro_timer",
    category: "clock",
    label: "Pomodoro Timer",
    tileLabel: "Focus Timer",
    description: "Slide minutes when paused, tap to start",
    defaultAccent: "#FB923C",
    defaultIcon: "timer",
  },
  {
    id: "preset-stopwatch",
    kind: "stopwatch_timer",
    category: "clock",
    label: "Stopwatch",
    tileLabel: "Stopwatch",
    description: "Live precision timer (Tap/Hold reset)",
    defaultAccent: "#14B8A6",
    defaultIcon: "watch",
  },

  // Character & Interactive
  {
    id: "preset-companion-bot",
    kind: "companion_bot",
    category: "fun",
    label: "BridgeBot Companion",
    tileLabel: "BridgeBot",
    description: "Animated buddy reacting to PC state",
    defaultAccent: "#38BDF8",
    defaultIcon: "sparkles",
  },
];

const CATEGORY_TABS: { id: PaletteCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "control", label: "Controls" },
  { id: "system", label: "System" },
  { id: "ai", label: "AI & Coding" },
  { id: "clock", label: "Clocks" },
  { id: "fun", label: "Buddy" },
];

const ACCENT_SWATCHES = [
  "#38BDF8",
  "#22C55E",
  "#A855F7",
  "#F59E0B",
  "#FBBF24",
  "#EC4899",
  "#EF4444",
  "#14B8A6",
  "#94A3B8",
];

const ICON_OPTIONS = [
  "zap",
  "mic-off",
  "mic",
  "volume-2",
  "volume-x",
  "sun",
  "music",
  "play",
  "skip-forward",
  "skip-back",
  "cpu",
  "memory-stick",
  "gauge",
  "activity",
  "hard-drive",
  "battery",
  "skull",
  "clock",
  "timer",
  "watch",
  "sparkles",
  "terminal",
  "globe",
  "power",
  "camera",
  "video",
  "folder",
  "rocket",
  "copy",
  "lock",
];

export function StudioView({
  committedLayout,
  draftLayout,
  actions,
  onSaveDraft,
  onPublish,
}: StudioViewProps) {
  const [layout, setLayout] = useState<DeckLayout>(() => draftLayout ?? committedLayout);
  const [pageIdx, setPageIdx] = useState(0);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [dragPreset, setDragPreset] = useState<PalettePreset | null>(null);
  const [category, setCategory] = useState<PaletteCategory>("all");
  const [dirty, setDirty] = useState(Boolean(draftLayout));

  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => {
      onSaveDraft(layout);
    }, 350);
    return () => clearTimeout(t);
  }, [layout, dirty, onSaveDraft]);

  const activePage = layout.pages[pageIdx] ?? layout.pages[0];
  const selectedTile = activePage?.tiles.find((t) => t.id === selectedTileId) ?? null;

  const updateLayout = (updater: (prev: DeckLayout) => DeckLayout) => {
    setDirty(true);
    setLayout((prev) => updater(prev));
  };

  const isCellOccupied = (col: number, row: number) =>
    activePage?.tiles.some(
      (t) => col >= t.col && col < t.col + t.col_span && row >= t.row && row < t.row + t.row_span,
    ) ?? false;

  const placePresetAt = (preset: PalettePreset, col: number, row: number) => {
    if (!activePage) return;
    const canSpanTwo =
      (preset.defaultColSpan ?? 1) === 2 &&
      col + 1 < layout.columns &&
      !isCellOccupied(col + 1, row);

    const newTile: DeckTile = {
      id: `tile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      col,
      row,
      col_span: canSpanTwo ? 2 : 1,
      row_span: 1,
      label: preset.tileLabel,
      icon: preset.defaultIcon,
      accent_hex: preset.defaultAccent,
      widget: preset.kind,
      action_id:
        preset.defaultActionId !== undefined
          ? preset.defaultActionId
          : preset.kind === "process_killer"
            ? "system.process_kill"
            : null,
    };

    updateLayout((prev) => ({
      ...prev,
      pages: prev.pages.map((p, idx) =>
        idx === pageIdx
          ? {
              ...p,
              tiles: [...p.tiles.filter((t) => !(t.col === col && t.row === row)), newTile],
            }
          : p,
      ),
    }));
    setSelectedTileId(newTile.id);
  };

  const updateSelectedTile = (patch: Partial<DeckTile>) => {
    if (!selectedTileId) return;
    updateLayout((prev) => ({
      ...prev,
      pages: prev.pages.map((p, idx) =>
        idx === pageIdx
          ? {
              ...p,
              tiles: p.tiles.map((t) => (t.id === selectedTileId ? { ...t, ...patch } : t)),
            }
          : p,
      ),
    }));
  };

  const deleteSelectedTile = () => {
    if (!selectedTileId) return;
    updateLayout((prev) => ({
      ...prev,
      pages: prev.pages.map((p, idx) =>
        idx === pageIdx
          ? { ...p, tiles: p.tiles.filter((t) => t.id !== selectedTileId) }
          : p,
      ),
    }));
    setSelectedTileId(null);
  };

  const addPage = () => {
    const nextIdx = layout.pages.length;
    updateLayout((prev) => ({
      ...prev,
      pages: [
        ...prev.pages,
        { id: `page-${Date.now().toString(36)}`, name: `Page ${nextIdx + 1}`, tiles: [] },
      ],
    }));
    setPageIdx(nextIdx);
  };

  const renameActivePage = (name: string) => {
    updateLayout((prev) => ({
      ...prev,
      pages: prev.pages.map((p, idx) => (idx === pageIdx ? { ...p, name } : p)),
    }));
  };

  const removeActivePage = () => {
    if (layout.pages.length <= 1) return;
    updateLayout((prev) => ({
      ...prev,
      pages: prev.pages.filter((_, idx) => idx !== pageIdx),
    }));
    setPageIdx((idx) => Math.max(0, idx - 1));
    setSelectedTileId(null);
  };

  const handlePublish = () => {
    const next = { ...layout, version: layout.version + 1 };
    setLayout(next);
    setDirty(false);
    onPublish(next);
  };

  const visiblePalette =
    category === "all"
      ? WIDGET_PALETTE
      : WIDGET_PALETTE.filter((item) => item.category === category);

  const cellEntries = [];
  for (let r = 0; r < layout.rows; r++) {
    for (let c = 0; c < layout.columns; c++) {
      const tile = activePage?.tiles.find(
        (t) => c >= t.col && c < t.col + t.col_span && r >= t.row && r < t.row + t.row_span,
      );
      if (!tile) {
        cellEntries.push({ type: "empty" as const, col: c, row: r });
      } else if (tile.col === c && tile.row === r) {
        cellEntries.push({ type: "tile" as const, tile });
      }
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {layout.pages.map((p, idx) => (
            <button
              key={p.id}
              onClick={() => {
                setPageIdx(idx);
                setSelectedTileId(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                idx === pageIdx
                  ? "bg-sky-600 text-white"
                  : "bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:bg-slate-200 dark:hover:bg-neutral-700"
              }`}
            >
              {p.name || "Untitled"}
            </button>
          ))}
          <button
            onClick={addPage}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Page
          </button>
          {activePage && (
            <input
              value={activePage.name}
              onChange={(e) => renameActivePage(e.target.value)}
              aria-label="Page Name"
              className="w-28 rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2 py-1 text-xs text-slate-800 dark:text-neutral-200"
              placeholder="Page name"
            />
          )}
          {layout.pages.length > 1 && (
            <button
              onClick={removeActivePage}
              title="Delete active page"
              className="rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={layout.orientation}
            onChange={(e) =>
              updateLayout((prev) => ({
                ...prev,
                orientation: e.target.value as DeckOrientation,
              }))
            }
            className="rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-neutral-200"
          >
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
            <option value="auto">Auto</option>
          </select>

          <select
            value={`${layout.columns}x${layout.rows}`}
            onChange={(e) => {
              const [cols, rows] = e.target.value.split("x").map(Number);
              updateLayout((prev) => ({ ...prev, columns: cols, rows }));
            }}
            className="rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-neutral-200"
          >
            <option value="4x2">4 × 2 Grid</option>
            <option value="5x3">5 × 3 Grid</option>
            <option value="6x3">6 × 3 Grid</option>
          </select>

          <span className="text-xs text-slate-500 dark:text-neutral-400">
            {dirty ? "Draft saved locally" : "Synced"}
          </span>

          <button
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Send className="h-3.5 w-3.5" />
            Publish to Phone
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-4 flex flex-col">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
            Widget Palette
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-neutral-500 mt-1 mb-2.5">
            Drag onto a cell or click to place on the first open slot.
          </p>

          <div className="flex flex-wrap gap-1 mb-3">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setCategory(tab.id)}
                className={`rounded-md px-2 py-1 text-[10.5px] font-semibold transition ${
                  category === tab.id
                    ? "bg-sky-600 text-white"
                    : "bg-slate-100 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400 hover:bg-slate-200 dark:hover:bg-neutral-700"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-1.5 max-h-[430px] overflow-y-auto pr-1">
            {visiblePalette.map((item) => (
              <button
                key={item.id}
                draggable
                onDragStart={() => setDragPreset(item)}
                onClick={() => {
                  for (let r = 0; r < layout.rows; r++) {
                    for (let c = 0; c < layout.columns; c++) {
                      if (!isCellOccupied(c, r)) {
                        placePresetAt(item, c, r);
                        return;
                      }
                    }
                  }
                }}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 px-3 py-2 text-left hover:border-sky-500/40 transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-800 dark:text-neutral-200 truncate">
                    {item.label}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-neutral-500 truncate">
                    {item.description}
                  </div>
                </div>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: item.defaultAccent }}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-4 flex flex-col justify-center">
          <div
            className="mx-auto w-full rounded-2xl border-2 border-slate-300 dark:border-neutral-800 bg-slate-100 dark:bg-black p-3"
            style={{
              maxWidth: layout.orientation === "portrait" ? "360px" : "100%",
              aspectRatio: layout.orientation === "portrait" ? "9 / 16" : "16 / 9",
            }}
          >
            <div
              className="grid h-full w-full gap-2"
              style={{
                gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
              }}
            >
              {cellEntries.map((entry) =>
                entry.type === "empty" ? (
                  <div
                    key={`empty-${entry.col}-${entry.row}`}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragPreset) {
                        placePresetAt(dragPreset, entry.col, entry.row);
                        setDragPreset(null);
                      }
                    }}
                    className="flex items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-neutral-800 text-[11px] text-slate-400 dark:text-neutral-600 hover:border-sky-500/40"
                  >
                    + Drop
                  </div>
                ) : (
                  <button
                    key={entry.tile.id}
                    onClick={() => setSelectedTileId(entry.tile.id)}
                    style={{
                      gridColumn: `${entry.tile.col + 1} / span ${entry.tile.col_span}`,
                      gridRow: `${entry.tile.row + 1} / span ${entry.tile.row_span}`,
                      borderColor:
                        selectedTileId === entry.tile.id
                          ? "#0284C7"
                          : `${entry.tile.accent_hex}66`,
                    }}
                    className="flex flex-col justify-between rounded-xl border bg-white dark:bg-neutral-950 p-3 text-left transition hover:bg-slate-50 dark:hover:bg-neutral-900"
                  >
                    <span className="text-[10px] font-mono uppercase text-slate-400 dark:text-neutral-500">
                      {entry.tile.widget}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {entry.tile.label}
                    </span>
                  </button>
                ),
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-3">
            Tile Inspector
          </h2>
          {!selectedTile ? (
            <p className="text-xs text-slate-500 dark:text-neutral-500">
              Select any tile on the canvas to configure label, icon, span, accent color, and action.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-neutral-400 mb-1">Label</label>
                <input
                  value={selectedTile.label}
                  onChange={(e) => updateSelectedTile({ label: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2.5 py-1.5 text-slate-900 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-neutral-400 mb-1">Icon</label>
                <select
                  value={selectedTile.icon}
                  onChange={(e) => updateSelectedTile({ icon: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2.5 py-1.5 text-slate-900 dark:text-neutral-100"
                >
                  {ICON_OPTIONS.map((ic) => (
                    <option key={ic} value={ic}>
                      {ic}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 dark:text-neutral-400 mb-1">Col Span</label>
                  <input
                    type="number"
                    min={1}
                    max={layout.columns - selectedTile.col}
                    value={selectedTile.col_span}
                    onChange={(e) =>
                      updateSelectedTile({ col_span: Math.max(1, Number(e.target.value)) })
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2.5 py-1.5 text-slate-900 dark:text-neutral-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-neutral-400 mb-1">Row Span</label>
                  <input
                    type="number"
                    min={1}
                    max={layout.rows - selectedTile.row}
                    value={selectedTile.row_span}
                    onChange={(e) =>
                      updateSelectedTile({ row_span: Math.max(1, Number(e.target.value)) })
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2.5 py-1.5 text-slate-900 dark:text-neutral-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-neutral-400 mb-1">Accent Color</label>
                <div className="flex flex-wrap gap-1.5">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateSelectedTile({ accent_hex: hex })}
                      className={`h-6 w-6 rounded-full border-2 ${
                        selectedTile.accent_hex === hex
                          ? "border-slate-900 dark:border-white"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-neutral-400 mb-1">
                  Allowlisted Action
                </label>
                <select
                  value={selectedTile.action_id ?? ""}
                  onChange={(e) =>
                    updateSelectedTile({ action_id: e.target.value ? e.target.value : null })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 px-2.5 py-1.5 text-slate-900 dark:text-neutral-100"
                >
                  <option value="">None (Telemetry / Passive)</option>
                  {actions.map((act) => (
                    <option key={act.id} value={act.id}>
                      {act.label} ({act.id})
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={deleteSelectedTile}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 py-2 text-red-600 dark:text-red-300 hover:bg-red-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Tile
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
