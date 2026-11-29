import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import {
  Activity,
  Camera,
  Clock,
  Cpu,
  Folder,
  Gauge,
  Globe,
  HardDrive,
  MemoryStick,
  Mic,
  MicOff,
  Music,
  Play,
  Power,
  Rocket,
  SkipBack,
  SkipForward,
  Skull,
  Terminal,
  Timer,
  Video,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react-native";
import type { DeckTile, WidgetKind } from "@deckbridge/protocol";
import { useDeckStore, useTelemetryStore } from "../../store/useDeckStore";
import { deckClient } from "../../services/deckClient";
import { useAppTheme, type AppThemeColors } from "../../hooks/useAppTheme";

interface TileRendererProps {
  tile: DeckTile;
  onOpenProcessKiller: () => void;
}

function resolveTileIcon(
  iconName: string,
  widget: WidgetKind,
  color: string,
  size: number,
  isMicAction: boolean,
  isActive: boolean,
) {
  if (isMicAction) {
    return isActive ? <MicOff size={size} color={color} /> : <Mic size={size} color={color} />;
  }

  switch (iconName) {
    case "mic":
      return <Mic size={size} color={color} />;
    case "mic-off":
      return <MicOff size={size} color={color} />;
    case "volume-2":
      return <Volume2 size={size} color={color} />;
    case "volume-x":
      return <VolumeX size={size} color={color} />;
    case "play":
      return <Play size={size} color={color} />;
    case "music":
      return <Music size={size} color={color} />;
    case "cpu":
      return <Cpu size={size} color={color} />;
    case "memory-stick":
      return <MemoryStick size={size} color={color} />;
    case "gauge":
      return <Gauge size={size} color={color} />;
    case "activity":
      return <Activity size={size} color={color} />;
    case "hard-drive":
      return <HardDrive size={size} color={color} />;
    case "skull":
      return <Skull size={size} color={color} />;
    case "timer":
      return <Timer size={size} color={color} />;
    case "clock":
      return <Clock size={size} color={color} />;
    case "terminal":
      return <Terminal size={size} color={color} />;
    case "globe":
      return <Globe size={size} color={color} />;
    case "power":
      return <Power size={size} color={color} />;
    case "camera":
      return <Camera size={size} color={color} />;
    case "video":
      return <Video size={size} color={color} />;
    case "folder":
      return <Folder size={size} color={color} />;
    case "rocket":
      return <Rocket size={size} color={color} />;
    case "zap":
      return <Zap size={size} color={color} />;
  }

  switch (widget) {
    case "cpu_gauge":
      return <Cpu size={size} color={color} />;
    case "ram_gauge":
      return <MemoryStick size={size} color={color} />;
    case "gpu_gauge":
      return <Gauge size={size} color={color} />;
    case "network_meter":
      return <Activity size={size} color={color} />;
    case "disk_list":
      return <HardDrive size={size} color={color} />;
    case "process_killer":
      return <Skull size={size} color={color} />;
    case "volume_slider":
      return <Volume2 size={size} color={color} />;
    case "media_controller":
      return <Music size={size} color={color} />;
    case "pomodoro_timer":
      return <Timer size={size} color={color} />;
    case "clock_badge":
      return <Clock size={size} color={color} />;
    default:
      return <Zap size={size} color={color} />;
  }
}

function formatRate(kbps: number): string {
  if (kbps >= 1024) {
    return `${(kbps / 1024).toFixed(1)} MB/s`;
  }
  return `${kbps} KB/s`;
}

const RadialGauge = React.memo(
  ({
    pct,
    accent,
    trackColor,
    size = 44,
  }: {
    pct: number;
    accent: string;
    trackColor: string;
    size?: number;
  }) => {
    const strokeWidth = 4.5;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(100, pct));
    const offset = circumference - (clamped / 100) * circumference;

    return (
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={accent}
          strokeWidth={strokeWidth}
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
    );
  },
);

const LinearBar = React.memo(
  ({
    pct,
    fillColor,
    trackColor,
    height = 4,
  }: {
    pct: number;
    fillColor: string;
    trackColor: string;
    height?: number;
  }) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return (
      <View style={[styles.barTrack, { backgroundColor: trackColor, height, borderRadius: height }]}>
        <View
          style={[
            styles.barFill,
            { backgroundColor: fillColor, width: `${clamped}%`, borderRadius: height },
          ]}
        />
      </View>
    );
  },
);

const CpuGaugeBody = React.memo(
  ({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
    const cpuLoad = useTelemetryStore((s) => s.cpuLoadPct);
    const cpuTemp = useTelemetryStore((s) => s.cpuTempC);
    return (
      <View style={styles.gaugeRow}>
        <View style={styles.gaugeTextCol}>
          <Text style={[styles.metricValue, { color: theme.text }]}>{cpuLoad.toFixed(0)}%</Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
            {cpuTemp !== null ? `${cpuTemp.toFixed(0)}°C Core` : "CPU Load"}
          </Text>
        </View>
        <RadialGauge pct={cpuLoad} accent={accent} trackColor={theme.pillBg} />
      </View>
    );
  },
);

const RamGaugeBody = React.memo(
  ({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
    const used = useTelemetryStore((s) => s.ramUsedMb);
    const total = useTelemetryStore((s) => s.ramTotalMb);
    const pct = total > 0 ? Math.round((used / total) * 100) : 0;
    return (
      <View style={styles.gaugeRow}>
        <View style={styles.gaugeTextCol}>
          <Text style={[styles.metricValue, { color: theme.text }]}>{pct}%</Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
            {(used / 1024).toFixed(1)}/{(total / 1024).toFixed(0)} GB
          </Text>
        </View>
        <RadialGauge pct={pct} accent={accent} trackColor={theme.pillBg} />
      </View>
    );
  },
);

const GpuGaugeBody = React.memo(
  ({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
    const gpuLoad = useTelemetryStore((s) => s.gpuLoadPct);
    const gpuTemp = useTelemetryStore((s) => s.gpuTempC);
    const vram = useTelemetryStore((s) => s.gpuVramUsedMb);
    return (
      <View style={styles.gaugeRow}>
        <View style={styles.gaugeTextCol}>
          <Text style={[styles.metricValue, { color: theme.text }]}>
            {gpuLoad !== null ? `${gpuLoad.toFixed(0)}%` : "N/A"}
          </Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
            {gpuTemp !== null ? `${gpuTemp.toFixed(0)}°C · ` : ""}
            {vram !== null ? `${vram} MB` : "No NVML"}
          </Text>
        </View>
        <RadialGauge pct={gpuLoad ?? 0} accent={accent} trackColor={theme.pillBg} />
      </View>
    );
  },
);

const NetMeterBody = React.memo(
  ({ theme }: { theme: AppThemeColors }) => {
    const rx = useTelemetryStore((s) => s.netRxKbps);
    const tx = useTelemetryStore((s) => s.netTxKbps);
    const rxPct = Math.min(100, Math.round((rx / 20_480) * 100));
    const txPct = Math.min(100, Math.round((tx / 10_240) * 100));
    return (
      <View style={styles.netBody}>
        <View style={styles.netRow}>
          <Text style={[styles.netDir, { color: theme.success }]}>DL</Text>
          <Text style={[styles.netVal, { color: theme.text }]}>{formatRate(rx)}</Text>
        </View>
        <LinearBar pct={rxPct} fillColor={theme.success} trackColor={theme.pillBg} height={3.5} />
        <View style={[styles.netRow, { marginTop: 4 }]}>
          <Text style={[styles.netDir, { color: theme.warning }]}>UL</Text>
          <Text style={[styles.netVal, { color: theme.text }]}>{formatRate(tx)}</Text>
        </View>
        <LinearBar pct={txPct} fillColor={theme.warning} trackColor={theme.pillBg} height={3.5} />
      </View>
    );
  },
);

const DiskListBody = React.memo(({ theme, accent }: { theme: AppThemeColors; accent: string }) => {
  const disks = useTelemetryStore((s) => s.disks);
  if (disks.length === 0) {
    return (
      <View style={styles.emptyBody}>
        <Text style={[styles.metricSub, { color: theme.muted }]}>Awaiting disk telemetry...</Text>
      </View>
    );
  }
  return (
    <View style={styles.listBody}>
      {disks.slice(0, 4).map((d) => {
        const pct = d.total_gb > 0 ? Math.round((d.used_gb / d.total_gb) * 100) : 0;
        const barColor = pct >= 90 ? theme.danger : pct >= 78 ? theme.warning : accent;
        return (
          <View key={d.mount_point} style={styles.diskItem}>
            <View style={styles.listRow}>
              <Text style={[styles.listLabel, { color: theme.text }]} numberOfLines={1}>
                {d.mount_point}
              </Text>
              <Text style={[styles.listVal, { color: theme.muted }]}>
                {d.used_gb.toFixed(0)} / {d.total_gb.toFixed(0)} GB ({pct}%)
              </Text>
            </View>
            <LinearBar pct={pct} fillColor={barColor} trackColor={theme.pillBg} height={5} />
          </View>
        );
      })}
    </View>
  );
});

const ProcessPreviewBody = React.memo(
  ({ theme, accent }: { theme: AppThemeColors; accent: string }) => {
    const procs = useTelemetryStore((s) => s.topProcesses);
    if (procs.length === 0) {
      return (
        <View style={styles.emptyBody}>
          <Text style={[styles.metricSub, { color: theme.muted }]}>Sampling top processes...</Text>
        </View>
      );
    }
    return (
      <View style={styles.listBody}>
        {procs.slice(0, 4).map((p) => {
          const cpuPct = Math.min(100, Math.max(0, p.cpu_pct));
          return (
            <View key={p.pid} style={styles.procRow}>
              <View style={styles.listRow}>
                <Text style={[styles.listLabel, { color: theme.text }]} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={[styles.listVal, { color: cpuPct > 30 ? theme.dangerText : theme.muted }]}>
                  {p.cpu_pct.toFixed(0)}% · {p.ram_mb}M
                </Text>
              </View>
              <LinearBar
                pct={cpuPct}
                fillColor={cpuPct > 40 ? theme.danger : accent}
                trackColor={theme.pillBg}
                height={3}
              />
            </View>
          );
        })}
      </View>
    );
  },
);

const ClockTileBody = React.memo(({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dateStr = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  return (
    <View style={styles.metricBody}>
      <Text style={[styles.clockVal, { color: accent }]}>{timeStr}</Text>
      <Text style={[styles.metricSub, { color: theme.muted }]}>{dateStr}</Text>
    </View>
  );
});

const PomodoroTileBody = React.memo(
  ({
    accent,
    theme,
    running,
    phase,
    secondsLeft,
  }: {
    accent: string;
    theme: AppThemeColors;
    running: boolean;
    phase: "focus" | "break";
    secondsLeft: number;
  }) => {
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    return (
      <View style={styles.metricBody}>
        <Text style={[styles.clockVal, { color: running ? accent : theme.text }]}>{formatted}</Text>
        <Text style={[styles.metricSub, { color: running ? accent : theme.muted }]}>
          {running ? `${phase.toUpperCase()} · Tap pause` : "Tap start · Hold reset"}
        </Text>
      </View>
    );
  },
);

export const TileRenderer = React.memo(({ tile, onOpenProcessKiller }: TileRendererProps) => {
  const [volumePct, setVolumePct] = useState(50);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoPhase, setPomoPhase] = useState<"focus" | "break">("focus");
  const [pomoSecs, setPomoSecs] = useState(25 * 60);

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const theme = useAppTheme();
  const tileState = useDeckStore((s) => s.tileStates[tile.id]);
  const accent = tile.accent_hex || theme.accent;
  const isActive = Boolean(tileState?.active);
  const isMicAction = tile.action_id === "system.mic_mute";

  useEffect(() => {
    if (tile.widget !== "pomodoro_timer" || !pomoRunning) return;
    const timer = setInterval(() => {
      setPomoSecs((prev) => {
        if (prev > 1) return prev - 1;
        const nextPhase = pomoPhase === "focus" ? "break" : "focus";
        setPomoPhase(nextPhase);
        return nextPhase === "focus" ? 25 * 60 : 5 * 60;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [tile.widget, pomoRunning, pomoPhase]);

  const animatePress = (down: boolean) => {
    Animated.spring(scaleAnim, {
      toValue: down ? 0.96 : 1,
      useNativeDriver: true,
      speed: 45,
      bounciness: 4,
    }).start();
  };

  const tileIcon = resolveTileIcon(
    tile.icon,
    tile.widget,
    isActive ? theme.danger : accent,
    17,
    isMicAction,
    isActive,
  );

  if (tile.widget === "media_controller") {
    return (
      <View
        style={[
          styles.tile,
          {
            backgroundColor: theme.tile,
            borderColor: theme.border,
          },
        ]}
      >
        <View style={[styles.accentRail, { backgroundColor: accent }]} />
        <View style={styles.headerRow}>
          <View style={[styles.iconChip, { backgroundColor: `${accent}20` }]}>{tileIcon}</View>
          <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
            {tile.label}
          </Text>
          <View style={[styles.statePill, { backgroundColor: theme.pillBg }]}>
            <Text style={[styles.statePillText, { color: theme.muted }]}>TRANSPORT</Text>
          </View>
        </View>

        <View style={styles.mediaControls}>
          <Pressable
            style={({ pressed }) => [
              styles.mediaBtn,
              {
                backgroundColor: pressed ? theme.tilePressed : theme.pillBg,
                borderColor: theme.border,
              },
            ]}
            onPress={() => void deckClient.invokeAction("system.media_prev")}
          >
            <SkipBack size={19} color={theme.textSecondary} />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.mediaPrimaryBtn,
              {
                backgroundColor: pressed ? accent : `${accent}29`,
                borderColor: `${accent}88`,
              },
            ]}
            onPress={() => void deckClient.invokeAction("system.media_play_pause")}
          >
            <Play size={21} color={accent} fill={`${accent}44`} />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.mediaBtn,
              {
                backgroundColor: pressed ? theme.tilePressed : theme.pillBg,
                borderColor: theme.border,
              },
            ]}
            onPress={() => void deckClient.invokeAction("system.media_next")}
          >
            <SkipForward size={19} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>
    );
  }

  if (tile.widget === "volume_slider") {
    const isMuted = Boolean(tileState?.active);
    const step = (delta: number) => {
      const next = Math.max(0, Math.min(100, volumePct + delta));
      setVolumePct(next);
      void deckClient.invokeAction("system.volume_set", { kind: "volume_set", level_pct: next });
    };

    return (
      <View
        style={[
          styles.tile,
          {
            backgroundColor: isMuted ? theme.dangerBg : theme.tile,
            borderColor: isMuted ? theme.dangerBorder : theme.border,
          },
        ]}
      >
        <View style={[styles.accentRail, { backgroundColor: isMuted ? theme.danger : accent }]} />
        <View style={styles.headerRow}>
          <View
            style={[
              styles.iconChip,
              { backgroundColor: isMuted ? `${theme.danger}24` : `${accent}20` },
            ]}
          >
            {isMuted ? <VolumeX size={16} color={theme.danger} /> : tileIcon}
          </View>
          <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
            {tile.label}
          </Text>
          <Text
            style={[
              styles.volBadge,
              { color: isMuted ? theme.dangerText : accent },
            ]}
          >
            {isMuted ? "MUTED" : `${volumePct}%`}
          </Text>
        </View>

        <View style={styles.volTrackWrap}>
          <LinearBar
            pct={isMuted ? 0 : volumePct}
            fillColor={isMuted ? theme.danger : accent}
            trackColor={theme.pillBg}
            height={5}
          />
          <View style={styles.volControls}>
            <Pressable
              style={({ pressed }) => [
                styles.volStepBtn,
                { backgroundColor: pressed ? theme.tilePressed : theme.pillBg },
              ]}
              onPress={() => step(-10)}
            >
              <Text style={[styles.volStepText, { color: theme.text }]}>−</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.volMuteBtn,
                {
                  backgroundColor: isMuted
                    ? theme.danger
                    : pressed
                      ? theme.tilePressed
                      : theme.pillBg,
                },
              ]}
              onPress={() => void deckClient.invokeAction("system.mute")}
            >
              <VolumeX size={16} color={isMuted ? "#FFFFFF" : theme.dangerText} />
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.volStepBtn,
                { backgroundColor: pressed ? theme.tilePressed : theme.pillBg },
              ]}
              onPress={() => step(10)}
            >
              <Text style={[styles.volStepText, { color: theme.text }]}>+</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  const isPassive =
    tile.widget === "cpu_gauge" ||
    tile.widget === "ram_gauge" ||
    tile.widget === "gpu_gauge" ||
    tile.widget === "network_meter" ||
    tile.widget === "disk_list" ||
    tile.widget === "clock_badge";

  const handlePress = () => {
    if (tile.widget === "process_killer") {
      onOpenProcessKiller();
      return;
    }
    if (tile.widget === "pomodoro_timer") {
      setPomoRunning((r) => !r);
    }
    if (tile.action_id) {
      void deckClient.invokeAction(tile.action_id);
    }
  };

  const handleLongPress = () => {
    if (tile.widget === "pomodoro_timer") {
      setPomoRunning(false);
      setPomoPhase("focus");
      setPomoSecs(25 * 60);
    }
  };

  const borderColor = isActive
    ? theme.danger
    : tile.widget === "toggle_button" && tileState?.active === false
      ? `${theme.success}77`
      : theme.border;

  const surfaceColor = isActive ? theme.dangerBg : theme.tile;

  return (
    <Animated.View style={[styles.animWrap, { transform: [{ scale: scaleAnim }] }]}>
      <Pressable
        disabled={isPassive && !tile.action_id}
        onPress={handlePress}
        onLongPress={handleLongPress}
        onPressIn={() => !isPassive && animatePress(true)}
        onPressOut={() => !isPassive && animatePress(false)}
        style={({ pressed }) => [
          styles.tile,
          {
            borderColor,
            backgroundColor: pressed && !isPassive ? theme.tilePressed : surfaceColor,
          },
        ]}
      >
        <View
          style={[
            styles.accentRail,
            { backgroundColor: isActive ? theme.danger : accent },
          ]}
        />

        <View style={styles.headerRow}>
          <View
            style={[
              styles.iconChip,
              {
                backgroundColor: isActive ? `${theme.danger}24` : `${accent}1E`,
              },
            ]}
          >
            {tileIcon}
          </View>
          <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
            {tile.label}
          </Text>

          {tile.widget === "toggle_button" && (
            <View
              style={[
                styles.ledPill,
                {
                  backgroundColor: isActive
                    ? "rgba(239, 68, 68, 0.22)"
                    : tileState?.active === false
                      ? theme.successBg
                      : theme.pillBg,
                },
              ]}
            >
              <View
                style={[
                  styles.ledDot,
                  {
                    backgroundColor: isActive
                      ? theme.danger
                      : tileState?.active === false
                        ? theme.success
                        : theme.muted,
                  },
                ]}
              />
              <Text
                style={[
                  styles.ledText,
                  {
                    color: isActive
                      ? theme.dangerText
                      : tileState?.active === false
                        ? theme.success
                        : theme.muted,
                  },
                ]}
              >
                {isActive ? "MUTED" : tileState?.active === false ? "LIVE" : "READY"}
              </Text>
            </View>
          )}

          {tile.widget === "process_killer" && (
            <View style={[styles.statePill, { backgroundColor: theme.dangerBg }]}>
              <Text style={[styles.statePillText, { color: theme.dangerText }]}>INSPECT</Text>
            </View>
          )}
        </View>

        {tile.widget === "cpu_gauge" && <CpuGaugeBody accent={accent} theme={theme} />}
        {tile.widget === "ram_gauge" && <RamGaugeBody accent={accent} theme={theme} />}
        {tile.widget === "gpu_gauge" && <GpuGaugeBody accent={accent} theme={theme} />}
        {tile.widget === "network_meter" && <NetMeterBody theme={theme} />}
        {tile.widget === "disk_list" && <DiskListBody theme={theme} accent={accent} />}
        {tile.widget === "process_killer" && <ProcessPreviewBody theme={theme} accent={accent} />}
        {tile.widget === "clock_badge" && <ClockTileBody accent={accent} theme={theme} />}
        {tile.widget === "pomodoro_timer" && (
          <PomodoroTileBody
            accent={accent}
            theme={theme}
            running={pomoRunning}
            phase={pomoPhase}
            secondsLeft={pomoSecs}
          />
        )}

        {(tile.widget === "action_button" || tile.widget === "toggle_button") && (
          <View style={styles.actionFooter}>
            <Text style={[styles.actionHint, { color: isActive ? theme.dangerText : theme.muted }]} numberOfLines={1}>
              {tileState?.badge_text ??
                (tile.widget === "toggle_button"
                  ? "Tap to toggle"
                  : tile.action_id
                    ? "Tap to run"
                    : "Unassigned")}
            </Text>
            {tileState?.exit_code !== null && tileState?.exit_code !== undefined && (
              <View style={[styles.codeBadge, { backgroundColor: theme.pillBg }]}>
                <Text style={[styles.codeText, { color: theme.textSecondary }]}>
                  exit {tileState.exit_code}
                </Text>
              </View>
            )}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  animWrap: {
    flex: 1,
  },
  tile: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 10,
    justifyContent: "space-between",
    overflow: "hidden",
  },
  accentRail: {
    position: "absolute",
    top: 0,
    left: 14,
    right: 14,
    height: 2,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    opacity: 0.85,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  iconChip: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  tileLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  statePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statePillText: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  ledPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 99,
  },
  ledDot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  ledText: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  gaugeRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 6,
  },
  gaugeTextCol: {
    flex: 1,
    justifyContent: "flex-end",
  },
  metricBody: {
    justifyContent: "flex-end",
  },
  metricValue: {
    fontSize: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  clockVal: {
    fontSize: 24,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  metricSub: {
    fontSize: 10.5,
    fontWeight: "500",
    marginTop: 1,
  },
  barTrack: {
    width: "100%",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
  },
  netBody: {
    justifyContent: "flex-end",
    gap: 3,
  },
  netRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  netDir: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  netVal: {
    fontSize: 12.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  listBody: {
    gap: 8,
    marginTop: 6,
    justifyContent: "center",
    flex: 1,
  },
  emptyBody: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  diskItem: {
    gap: 4,
  },
  procRow: {
    gap: 3,
  },
  listRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  listLabel: {
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
  },
  listVal: {
    fontSize: 11,
    fontFamily: "monospace",
  },
  mediaControls: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
    gap: 10,
    marginTop: 4,
  },
  mediaBtn: {
    flex: 1,
    maxWidth: 74,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  mediaPrimaryBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  volBadge: {
    fontSize: 11,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  volTrackWrap: {
    gap: 7,
  },
  volControls: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
  },
  volStepBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  volMuteBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  volStepText: {
    fontSize: 18,
    fontWeight: "700",
  },
  actionFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
  },
  actionHint: {
    fontSize: 10.5,
    fontWeight: "600",
    flex: 1,
  },
  codeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  codeText: {
    fontSize: 10,
    fontFamily: "monospace",
  },
});
