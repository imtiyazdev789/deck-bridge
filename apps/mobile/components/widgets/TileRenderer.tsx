import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  Activity,
  Clock,
  Cpu,
  Gauge,
  HardDrive,
  MemoryStick,
  Music,
  Play,
  SkipBack,
  SkipForward,
  Skull,
  Timer,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react-native";
import type { DeckTile } from "@deckbridge/protocol";
import { useDeckStore, useTelemetryStore } from "../../store/useDeckStore";
import { deckClient } from "../../services/deckClient";
import { useAppTheme } from "../../hooks/useAppTheme";

interface TileRendererProps {
  tile: DeckTile;
  onOpenProcessKiller: () => void;
}

const CpuGaugeBody = React.memo(({ accent, subColor }: { accent: string; subColor: string }) => {
  const cpuLoad = useTelemetryStore((s) => s.cpuLoadPct);
  const cpuTemp = useTelemetryStore((s) => s.cpuTempC);
  return (
    <View style={styles.metricBody}>
      <Text style={[styles.metricValue, { color: accent }]}>{cpuLoad.toFixed(0)}%</Text>
      <Text style={[styles.metricSub, { color: subColor }]}>
        {cpuTemp !== null ? `${cpuTemp.toFixed(0)}°C` : "Temp N/A"}
      </Text>
    </View>
  );
});

const RamGaugeBody = React.memo(({ accent, subColor }: { accent: string; subColor: string }) => {
  const used = useTelemetryStore((s) => s.ramUsedMb);
  const total = useTelemetryStore((s) => s.ramTotalMb);
  const pct = total > 0 ? Math.round((used / total) * 100) : 0;
  return (
    <View style={styles.metricBody}>
      <Text style={[styles.metricValue, { color: accent }]}>{pct}%</Text>
      <Text style={[styles.metricSub, { color: subColor }]}>
        {(used / 1024).toFixed(1)}/{(total / 1024).toFixed(0)} GB
      </Text>
    </View>
  );
});

const GpuGaugeBody = React.memo(({ accent, subColor }: { accent: string; subColor: string }) => {
  const gpuLoad = useTelemetryStore((s) => s.gpuLoadPct);
  const gpuTemp = useTelemetryStore((s) => s.gpuTempC);
  const vram = useTelemetryStore((s) => s.gpuVramUsedMb);
  return (
    <View style={styles.metricBody}>
      <Text style={[styles.metricValue, { color: accent }]}>
        {gpuLoad !== null ? `${gpuLoad.toFixed(0)}%` : "N/A"}
      </Text>
      <Text style={[styles.metricSub, { color: subColor }]}>
        {gpuTemp !== null ? `${gpuTemp.toFixed(0)}°C ` : ""}
        {vram !== null ? `${vram} MB` : "No NVML"}
      </Text>
    </View>
  );
});

const NetMeterBody = React.memo(({ accent, subColor }: { accent: string; subColor: string }) => {
  const rx = useTelemetryStore((s) => s.netRxKbps);
  const tx = useTelemetryStore((s) => s.netTxKbps);
  return (
    <View style={styles.metricBody}>
      <Text style={[styles.metricSmallVal, { color: accent }]}>↓ {rx} KB/s</Text>
      <Text style={[styles.metricSub, { color: subColor }]}>↑ {tx} KB/s</Text>
    </View>
  );
});

const DiskListBody = React.memo(({ textColor, subColor }: { textColor: string; subColor: string }) => {
  const disks = useTelemetryStore((s) => s.disks);
  return (
    <View style={styles.listBody}>
      {disks.slice(0, 3).map((d) => (
        <View key={d.mount_point} style={styles.listRow}>
          <Text style={[styles.listLabel, { color: textColor }]} numberOfLines={1}>
            {d.mount_point}
          </Text>
          <Text style={[styles.listVal, { color: subColor }]}>
            {d.used_gb.toFixed(0)}/{d.total_gb.toFixed(0)}G
          </Text>
        </View>
      ))}
    </View>
  );
});

const ProcessPreviewBody = React.memo(({ textColor, subColor }: { textColor: string; subColor: string }) => {
  const procs = useTelemetryStore((s) => s.topProcesses);
  return (
    <View style={styles.listBody}>
      {procs.slice(0, 3).map((p) => (
        <View key={p.pid} style={styles.listRow}>
          <Text style={[styles.listLabel, { color: textColor }]} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={[styles.listVal, { color: subColor }]}>{p.cpu_pct.toFixed(0)}%</Text>
        </View>
      ))}
    </View>
  );
});

export const TileRenderer = React.memo(({ tile, onOpenProcessKiller }: TileRendererProps) => {
  const [volumePct, setVolumePct] = useState(50);
  const theme = useAppTheme();
  const tileState = useDeckStore((s) => s.tileStates[tile.id]);
  const accent = tile.accent_hex || "#38BDF8";

  const renderIcon = () => {
    const color = tileState?.active ? "#EF4444" : accent;
    switch (tile.widget) {
      case "cpu_gauge":
        return <Cpu size={18} color={color} />;
      case "ram_gauge":
        return <MemoryStick size={18} color={color} />;
      case "gpu_gauge":
        return <Gauge size={18} color={color} />;
      case "network_meter":
        return <Activity size={18} color={color} />;
      case "disk_list":
        return <HardDrive size={18} color={color} />;
      case "process_killer":
        return <Skull size={18} color={color} />;
      case "volume_slider":
        return <Volume2 size={18} color={color} />;
      case "media_controller":
        return <Music size={18} color={color} />;
      case "pomodoro_timer":
        return <Timer size={18} color={color} />;
      case "clock_badge":
        return <Clock size={18} color={color} />;
      default:
        return <Zap size={18} color={color} />;
    }
  };

  if (tile.widget === "media_controller") {
    return (
      <View
        style={[
          styles.tile,
          { backgroundColor: theme.tile, borderColor: `${accent}55` },
        ]}
      >
        <View style={styles.headerRow}>
          {renderIcon()}
          <Text style={[styles.tileLabel, { color: theme.text }]}>{tile.label}</Text>
        </View>
        <View style={styles.mediaControls}>
          <Pressable
            style={[styles.mediaBtn, { backgroundColor: theme.pillBg }]}
            onPress={() => void deckClient.invokeAction("system.media_prev")}
          >
            <SkipBack size={20} color={theme.textSecondary} />
          </Pressable>
          <Pressable
            style={[styles.mediaBtn, { backgroundColor: `${accent}33` }]}
            onPress={() => void deckClient.invokeAction("system.media_play_pause")}
          >
            <Play size={22} color={accent} />
          </Pressable>
          <Pressable
            style={[styles.mediaBtn, { backgroundColor: theme.pillBg }]}
            onPress={() => void deckClient.invokeAction("system.media_next")}
          >
            <SkipForward size={20} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>
    );
  }

  if (tile.widget === "volume_slider") {
    const step = (delta: number) => {
      const next = Math.max(0, Math.min(100, volumePct + delta));
      setVolumePct(next);
      void deckClient.invokeAction("system.volume_set", { kind: "volume_set", level_pct: next });
    };
    return (
      <View
        style={[
          styles.tile,
          { backgroundColor: theme.tile, borderColor: `${accent}55` },
        ]}
      >
        <View style={styles.headerRow}>
          {renderIcon()}
          <Text style={[styles.tileLabel, { color: theme.text }]}>
            {tile.label} ({volumePct}%)
          </Text>
        </View>
        <View style={styles.mediaControls}>
          <Pressable
            style={[styles.mediaBtn, { backgroundColor: theme.pillBg }]}
            onPress={() => step(-10)}
          >
            <Text style={[styles.volText, { color: theme.text }]}>-</Text>
          </Pressable>
          <Pressable
            style={[styles.mediaBtn, { backgroundColor: theme.pillBg }]}
            onPress={() => void deckClient.invokeAction("system.mute")}
          >
            <VolumeX size={18} color="#EF4444" />
          </Pressable>
          <Pressable
            style={[styles.mediaBtn, { backgroundColor: theme.pillBg }]}
            onPress={() => step(10)}
          >
            <Text style={[styles.volText, { color: theme.text }]}>+</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const handlePress = () => {
    if (tile.widget === "process_killer") {
      onOpenProcessKiller();
      return;
    }
    if (tile.action_id) {
      void deckClient.invokeAction(tile.action_id);
    }
  };

  const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.tile,
        {
          borderColor: tileState?.active ? "#EF4444" : `${accent}55`,
          backgroundColor: pressed ? theme.tilePressed : theme.tile,
        },
      ]}
    >
      <View style={styles.headerRow}>
        {renderIcon()}
        <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
          {tile.label}
        </Text>
      </View>

      {tile.widget === "cpu_gauge" && <CpuGaugeBody accent={accent} subColor={theme.muted} />}
      {tile.widget === "ram_gauge" && <RamGaugeBody accent={accent} subColor={theme.muted} />}
      {tile.widget === "gpu_gauge" && <GpuGaugeBody accent={accent} subColor={theme.muted} />}
      {tile.widget === "network_meter" && <NetMeterBody accent={accent} subColor={theme.muted} />}
      {tile.widget === "disk_list" && (
        <DiskListBody textColor={theme.textSecondary} subColor={theme.muted} />
      )}
      {tile.widget === "process_killer" && (
        <ProcessPreviewBody textColor={theme.textSecondary} subColor={theme.muted} />
      )}
      {tile.widget === "clock_badge" && (
        <View style={styles.metricBody}>
          <Text style={[styles.metricValue, { color: accent }]}>{nowStr}</Text>
        </View>
      )}
      {(tile.widget === "action_button" ||
        tile.widget === "toggle_button" ||
        tile.widget === "pomodoro_timer") && (
        <View style={styles.actionFooter}>
          {tileState?.badge_text && (
            <Text style={[styles.badgeText, { color: theme.muted }]}>{tileState.badge_text}</Text>
          )}
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    justifyContent: "space-between",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },
  metricBody: {
    justifyContent: "flex-end",
  },
  metricValue: {
    fontSize: 22,
    fontWeight: "700",
  },
  metricSmallVal: {
    fontSize: 15,
    fontWeight: "700",
  },
  metricSub: {
    fontSize: 11,
    marginTop: 2,
  },
  listBody: {
    gap: 4,
  },
  listRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  listLabel: {
    fontSize: 11,
    maxWidth: "70%",
  },
  listVal: {
    fontSize: 11,
    fontFamily: "monospace",
  },
  mediaControls: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
  },
  mediaBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  volText: {
    fontSize: 18,
    fontWeight: "700",
  },
  actionFooter: {
    alignItems: "flex-end",
  },
  badgeText: {
    fontSize: 11,
    fontFamily: "monospace",
  },
});
