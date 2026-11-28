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

const WIDGET_PALETTE: { kind: WidgetKind; label: string; defaultAccent: string; defaultIcon: string }[] = [
  { kind: "action_button", label: "Action Button", defaultAccent: "#38BDF8", defaultIcon: "zap" },
  { kind: "toggle_button", label: "Toggle Button", defaultAccent: "#EF4444", defaultIcon: "mic-off" },
  { kind: "volume_slider", label: "Volume Slider", defaultAccent: "#14B8A6", defaultIcon: "volume-2" },
  { kind: "media_controller", label: "Media Controls", defaultAccent: "#EC4899", defaultIcon: "music" },
  { kind: "cpu_gauge", label: "CPU Gauge", defaultAccent: "#38BDF8", defaultIcon: "cpu" },
  { kind: "ram_gauge", label: "RAM Gauge", defaultAccent: "#A855F7", defaultIcon: "memory-stick" },
  { kind: "gpu_gauge", label: "GPU Gauge", defaultAccent: "#22C55E", defaultIcon: "gauge" },
  { kind: "network_meter", label: "Network Meter", defaultAccent: "#F59E0B", defaultIcon: "activity" },
  { kind: "disk_list", label: "Disk Usage", defaultAccent: "#60A5FA", defaultIcon: "hard-drive" },
  { kind: "process_killer", label: "Process Killer", defaultAccent: "#F87171", defaultIcon: "skull" },
  { kind: "pomodoro_timer", label: "Pomodoro Timer", defaultAccent: "#FB923C", defaultIcon: "timer" },
  { kind: "clock_badge", label: "Clock Badge", defaultAccent: "#94A3B8", defaultIcon: "clock" },
];

const ACCENT_SWATCHES = [
  "#38BDF8",
  "#22C55E",
  "#A855F7",
  "#F59E0B",
  "#EC4899",
  "#EF4444",
  "#14B8A6",
  "#94A3B8",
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
  const [dragWidget, setDragWidget] = useState<WidgetKind | null>(null);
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

  const placeWidgetAt = (kind: WidgetKind, col: number, row: number) => {
    if (!activePage) return;
    const meta = WIDGET_PALETTE.find((w) => w.kind === kind)!;
    const newTile: DeckTile = {
      id: `tile-${Date.now().toString(36)}`,
      col,
      row,
      col_span: 1,
      row_span: 1,
      label: meta.label,
      icon: meta.defaultIcon,
      accent_hex: meta.defaultAccent,
      widget: kind,
      action_id: kind === "process_killer" ? "system.process_kill" : null,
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

  const handlePublish = () => {
    const next = { ...layout, version: layout.version + 1 };
    setLayout(next);
    setDirty(false);
    onPublish(next);
  };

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
              {p.name}
            </button>
          ))}
          <button
            onClick={addPage}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Page
          </button>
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
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2">
            Widget Palette
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-neutral-500 mb-3">
            Drag onto a grid cell or click to place on the first open slot.
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {WIDGET_PALETTE.map((item) => (
              <button
                key={item.kind}
                draggable
                onDragStart={() => setDragWidget(item.kind)}
                onClick={() => {
                  for (let r = 0; r < layout.rows; r++) {
                    for (let c = 0; c < layout.columns; c++) {
                      const occupied = activePage?.tiles.some(
                        (t) =>
                          c >= t.col &&
                          c < t.col + t.col_span &&
                          r >= t.row &&
                          r < t.row + t.row_span,
                      );
                      if (!occupied) {
                        placeWidgetAt(item.kind, c, r);
                        return;
                      }
                    }
                  }
                }}
                className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 px-3 py-2 text-left text-xs text-slate-800 dark:text-neutral-200 hover:border-sky-500/40"
              >
                <span>{item.label}</span>
                <span
                  className="h-2.5 w-2.5 rounded-full"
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
                      if (dragWidget) {
                        placeWidgetAt(dragWidget, entry.col, entry.row);
                        setDragWidget(null);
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
              Select any tile on the canvas to configure label, span, accent color, and action.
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
