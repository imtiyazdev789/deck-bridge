import React, { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import * as Brightness from "expo-brightness";
import * as Haptics from "expo-haptics";
import Svg, { Circle } from "react-native-svg";
import {
  Activity,
  Battery,
  BatteryCharging,
  Camera,
  Clock,
  Copy,
  Cpu,
  Folder,
  Gauge,
  Globe,
  HardDrive,
  Lock,
  Maximize2,
  MemoryStick,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Power,
  Rocket,
  SkipBack,
  SkipForward,
  Skull,
  Sparkles,
  Sun,
  Terminal,
  Timer,
  Video,
  Volume2,
  VolumeX,
  Watch,
  Zap,
} from "lucide-react-native";
import type { AiUsageSummary, DeckTile, WidgetKind } from "@deckbridge/protocol";
import {
  useConnectionStore,
  useDeckStore,
  useHealthStore,
  useTelemetryStore,
} from "../../store/useDeckStore";
import { deckClient } from "../../services/deckClient";
import { useAppTheme, type AppThemeColors } from "../../hooks/useAppTheme";
import { AnalogClockDial } from "../ClockWidget";
import { BridgeMascot, type MascotMood } from "../BridgeMascot";

interface TileRendererProps {
  tile: DeckTile;
  onOpenProcessKiller: () => void;
  onOpenNightClock?: () => void;
  onOpenMediaControls?: () => void;
  onOpenClipboardModal?: () => void;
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
    case "sun":
      return <Sun size={size} color={color} />;
    case "play":
      return <Play size={size} color={color} />;
    case "skip-forward":
      return <SkipForward size={size} color={color} />;
    case "skip-back":
      return <SkipBack size={size} color={color} />;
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
    case "battery":
      return <Battery size={size} color={color} />;
    case "skull":
      return <Skull size={size} color={color} />;
    case "timer":
      return <Timer size={size} color={color} />;
    case "watch":
      return <Watch size={size} color={color} />;
    case "clock":
      return <Clock size={size} color={color} />;
    case "sparkles":
      return <Sparkles size={size} color={color} />;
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
    case "copy":
      return <Copy size={size} color={color} />;
    case "lock":
      return <Lock size={size} color={color} />;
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
    case "system_overview":
      return <Activity size={size} color={color} />;
    case "disk_list":
      return <HardDrive size={size} color={color} />;
    case "process_killer":
      return <Skull size={size} color={color} />;
    case "volume_slider":
    case "audio_output_switcher":
      return <Volume2 size={size} color={color} />;
    case "brightness_slider":
      return <Sun size={size} color={color} />;
    case "media_controller":
    case "now_playing":
      return <Music size={size} color={color} />;
    case "pomodoro_timer":
      return <Timer size={size} color={color} />;
    case "stopwatch_timer":
      return <Watch size={size} color={color} />;
    case "clock_badge":
    case "analog_clock":
      return <Clock size={size} color={color} />;
    case "companion_bot":
    case "claude_usage":
      return <Sparkles size={size} color={color} />;
    case "codex_usage":
      return <Terminal size={size} color={color} />;
    case "port_monitor":
      return <Globe size={size} color={color} />;
    case "clipboard_snippet":
      return <Copy size={size} color={color} />;
    case "obs_controller":
      return <Video size={size} color={color} />;
    case "docker_monitor":
      return <Terminal size={size} color={color} />;
    case "battery_health":
      return <Battery size={size} color={color} />;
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

export function formatMediaTime(ms: number): string {
  const totalSecs = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(1)}k`;
  }
  return String(tokens);
}

export const TouchSlider = React.memo(
  ({
    valuePct,
    accent,
    trackColor,
    thumbBorderColor,
    disabled = false,
    minPct = 0,
    onChange,
    onCommit,
  }: {
    valuePct: number;
    accent: string;
    trackColor: string;
    thumbBorderColor: string;
    disabled?: boolean;
    minPct?: number;
    onChange: (pct: number) => void;
    onCommit?: (pct: number) => void;
  }) => {
    const trackRef = useRef<ComponentRef<typeof View> | null>(null);
    const metricsRef = useRef({ pageX: 0, width: 1 });
    const latestPctRef = useRef(valuePct);
    const [dragging, setDragging] = useState(false);

    const onChangeRef = useRef(onChange);
    const onCommitRef = useRef(onCommit);
    onChangeRef.current = onChange;
    onCommitRef.current = onCommit;

    const clamped = Math.max(minPct, Math.min(100, valuePct));

    const computeFromPageX = (pageX: number, fallbackLocX?: number) => {
      const { pageX: left, width } = metricsRef.current;
      let ratio: number;
      if (width > 10 && left >= 0) {
        ratio = (pageX - left) / width;
      } else if (fallbackLocX !== undefined && width > 10) {
        ratio = fallbackLocX / width;
      } else {
        return latestPctRef.current;
      }
      const next = Math.round(Math.max(minPct, Math.min(100, ratio * 100)));
      latestPctRef.current = next;
      return next;
    };

    const panResponder = useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: () => !disabled,
          onMoveShouldSetPanResponder: () => !disabled,
          onStartShouldSetPanResponderCapture: () => !disabled,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: (evt) => {
            setDragging(true);
            const pageX = evt.nativeEvent.pageX;
            const locX = evt.nativeEvent.locationX;
            trackRef.current?.measureInWindow((x, _y, width) => {
              if (width > 0) {
                metricsRef.current = { pageX: x, width };
                const next = computeFromPageX(pageX, locX);
                onChangeRef.current(next);
              }
            });
            const immediate = computeFromPageX(pageX, locX);
            onChangeRef.current(immediate);
            if (useDeckStore.getState().prefs.hapticsEnabled) {
              void Haptics.selectionAsync().catch(() => {});
            }
          },
          onPanResponderMove: (evt) => {
            const next = computeFromPageX(evt.nativeEvent.pageX);
            onChangeRef.current(next);
          },
          onPanResponderRelease: (evt) => {
            const finalPct = computeFromPageX(evt.nativeEvent.pageX);
            setDragging(false);
            onChangeRef.current(finalPct);
            onCommitRef.current?.(finalPct);
          },
          onPanResponderTerminate: () => {
            setDragging(false);
            onCommitRef.current?.(latestPctRef.current);
          },
        }),
      [disabled, minPct],
    );

    return (
      <View
        ref={trackRef}
        onLayout={(e) => {
          const width = e.nativeEvent.layout.width;
          if (width > 0) {
            metricsRef.current.width = width;
          }
          trackRef.current?.measureInWindow((x, _y, w) => {
            if (w > 0) metricsRef.current = { pageX: x, width: w };
          });
        }}
        style={styles.sliderHitArea}
        {...panResponder.panHandlers}
      >
        <View style={[styles.sliderTrack, { backgroundColor: trackColor }]}>
          <View
            style={[
              styles.sliderFill,
              {
                width: `${clamped}%`,
                backgroundColor: accent,
              },
            ]}
          />
        </View>
          {dragging && (
            <View
              pointerEvents="none"
              style={[
                styles.sliderTooltip,
                {
                  left: `${clamped}%`,
                  backgroundColor: accent,
                },
              ]}
            >
              <Text style={styles.sliderTooltipText}>{clamped}%</Text>
            </View>
          )}
          <View
            pointerEvents="none"
            style={[
              styles.sliderThumb,
              {
                left: `${clamped}%`,
                backgroundColor: "#FFFFFF",
                borderColor: accent,
                shadowColor: thumbBorderColor,
                transform: [{ translateX: -9 }, { scale: dragging ? 1.24 : 1 }],
              },
            ]}
          />
      </View>
    );
  },
);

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
    const vramTotal = useTelemetryStore((s) => s.gpuVramTotalMb);
    const powerWatts = useTelemetryStore((s) => s.gpuPowerWatts);
    const fanPct = useTelemetryStore((s) => s.gpuFanPct);

    const vramStr =
      vram !== null && vramTotal !== null && vramTotal > 0
        ? `${(vram / 1024).toFixed(1)}/${(vramTotal / 1024).toFixed(0)}G`
        : vram !== null
          ? `${vram}MB`
          : "No sensor";
    const metaParts: string[] = [];
    if (gpuTemp !== null) metaParts.push(`${gpuTemp.toFixed(0)}°C`);
    if (powerWatts !== null) metaParts.push(`${powerWatts.toFixed(0)}W`);
    else if (fanPct !== null) metaParts.push(`${fanPct}% fan`);
    metaParts.push(vramStr);

    return (
      <View style={styles.gaugeRow}>
        <View style={styles.gaugeTextCol}>
          <Text style={[styles.metricValue, { color: theme.text }]}>
            {gpuLoad !== null ? `${gpuLoad.toFixed(0)}%` : "N/A"}
          </Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
            {metaParts.join(" · ")}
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

const SystemOverviewBody = React.memo(
  ({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
    const cpu = useTelemetryStore((s) => s.cpuLoadPct);
    const used = useTelemetryStore((s) => s.ramUsedMb);
    const total = useTelemetryStore((s) => s.ramTotalMb);
    const gpu = useTelemetryStore((s) => s.gpuLoadPct);
    const rx = useTelemetryStore((s) => s.netRxKbps);
    const ramPct = total > 0 ? Math.round((used / total) * 100) : 0;

    return (
      <View style={styles.overviewBody}>
        <View style={styles.overviewGrid}>
          <View style={styles.overviewCell}>
            <View style={styles.listRow}>
              <Text style={[styles.overviewKey, { color: theme.muted }]}>CPU</Text>
              <Text style={[styles.overviewNum, { color: accent }]}>{cpu.toFixed(0)}%</Text>
            </View>
            <LinearBar pct={cpu} fillColor={accent} trackColor={theme.pillBg} height={4} />
          </View>
          <View style={styles.overviewCell}>
            <View style={styles.listRow}>
              <Text style={[styles.overviewKey, { color: theme.muted }]}>RAM</Text>
              <Text style={[styles.overviewNum, { color: "#A855F7" }]}>{ramPct}%</Text>
            </View>
            <LinearBar pct={ramPct} fillColor="#A855F7" trackColor={theme.pillBg} height={4} />
          </View>
          <View style={styles.overviewCell}>
            <View style={styles.listRow}>
              <Text style={[styles.overviewKey, { color: theme.muted }]}>GPU</Text>
              <Text style={[styles.overviewNum, { color: theme.success }]}>
                {gpu !== null ? `${gpu.toFixed(0)}%` : "N/A"}
              </Text>
            </View>
            <LinearBar pct={gpu ?? 0} fillColor={theme.success} trackColor={theme.pillBg} height={4} />
          </View>
          <View style={styles.overviewCell}>
            <View style={styles.listRow}>
              <Text style={[styles.overviewKey, { color: theme.muted }]}>NET</Text>
              <Text style={[styles.overviewNum, { color: theme.warning }]} numberOfLines={1}>
                {formatRate(rx)}
              </Text>
            </View>
            <LinearBar
              pct={Math.min(100, Math.round((rx / 20_480) * 100))}
              fillColor={theme.warning}
              trackColor={theme.pillBg}
              height={4}
            />
          </View>
        </View>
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
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dateStr = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  return (
    <View style={styles.gaugeRow}>
      <View style={styles.gaugeTextCol}>
        <Text style={[styles.clockVal, { color: accent }]} numberOfLines={1}>
          {timeStr}
        </Text>
        <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
          {dateStr}
        </Text>
      </View>
      <AnalogClockDial
        date={now}
        size={44}
        accent={accent}
        faceColor={theme.surface}
        rimColor={theme.border}
        handColor={theme.text}
      />
    </View>
  );
});

const AnalogClockTileBody = React.memo(
  ({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
      const id = setInterval(() => setNow(new Date()), 1000);
      return () => clearInterval(id);
    }, []);
    const timeSec = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const dateStr = now.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
    });

    return (
      <View style={styles.analogRow}>
        <AnalogClockDial
          date={now}
          size={58}
          accent={accent}
          faceColor={theme.surface}
          rimColor={theme.border}
          handColor={theme.text}
        />
        <View style={styles.gaugeTextCol}>
          <Text style={[styles.analogDigital, { color: theme.text }]} numberOfLines={1}>
            {timeSec}
          </Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
            {dateStr}
          </Text>
        </View>
      </View>
    );
  },
);

const CompanionBotBody = React.memo(
  ({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
    const status = useConnectionStore((s) => s.status);
    const cpu = useTelemetryStore((s) => s.cpuLoadPct);
    const gpu = useTelemetryStore((s) => s.gpuLoadPct);
    const tileStates = useDeckStore((s) => s.tileStates);

    const anyMuted = Object.values(tileStates).some(
      (st) => st.active === true && st.badge_text?.toLowerCase().includes("muted"),
    );

    const mood: MascotMood =
      status !== "connected"
        ? "sleeping"
        : anyMuted
          ? "muted"
          : cpu >= 80 || (gpu ?? 0) >= 85
            ? "hot"
            : "live";

    const statusLine =
      mood === "sleeping"
        ? "Standby mode"
        : mood === "muted"
          ? "Mic is muted"
          : mood === "hot"
            ? `Heavy ${cpu.toFixed(0)}% CPU`
            : `PC calm · ${cpu.toFixed(0)}%`;

    return (
      <View style={styles.gaugeRow}>
        <View style={styles.gaugeTextCol}>
          <Text style={[styles.companionMood, { color: theme.text }]} numberOfLines={1}>
            {mood.toUpperCase()}
          </Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
            {statusLine}
          </Text>
        </View>
        <BridgeMascot mood={mood} size={50} accentColor={accent} showBubble />
      </View>
    );
  },
);

const BatteryHealthBody = React.memo(
  ({ accent, theme }: { accent: string; theme: AppThemeColors }) => {
    const batteryPct = useHealthStore((s) => s.batteryPct);
    const isCharging = useHealthStore((s) => s.isCharging);
    const tempCelsius = useHealthStore((s) => s.tempCelsius);
    const ambientLux = useHealthStore((s) => s.ambientLux);

    return (
      <View style={styles.gaugeRow}>
        <View style={styles.gaugeTextCol}>
          <Text style={[styles.metricValue, { color: isCharging ? theme.success : theme.text }]}>
            {batteryPct}%
          </Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
            {isCharging ? "Charging" : "Battery"}
            {tempCelsius !== null ? ` · ${tempCelsius.toFixed(0)}°C` : ""}
            {ambientLux !== null ? ` · ${ambientLux.toFixed(0)}lx` : ""}
          </Text>
        </View>
        <RadialGauge
          pct={batteryPct}
          accent={isCharging ? theme.success : accent}
          trackColor={theme.pillBg}
        />
      </View>
    );
  },
);

const PomodoroTileBody = React.memo(
  ({
    accent,
    theme,
    running,
    phase,
    secondsLeft,
    focusMins,
    onChangeMins,
  }: {
    accent: string;
    theme: AppThemeColors;
    running: boolean;
    phase: "focus" | "break";
    secondsLeft: number;
    focusMins: number;
    onChangeMins: (mins: number) => void;
  }) => {
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    const totalSecs = (phase === "focus" ? focusMins : 5) * 60;
    const pct = totalSecs > 0 ? Math.round(((totalSecs - secondsLeft) / totalSecs) * 100) : 0;

    return (
      <View style={styles.metricBody}>
        <View style={styles.listRow}>
          <Text style={[styles.clockVal, { color: running ? accent : theme.text }]}>
            {formatted}
          </Text>
          <Text style={[styles.metricSub, { color: running ? accent : theme.muted }]}>
            {running ? phase.toUpperCase() : "TAP START"}
          </Text>
        </View>
        {!running ? (
          <TouchSlider
            valuePct={Math.round(((focusMins - 5) / 55) * 100)}
            accent={accent}
            trackColor={theme.pillBg}
            thumbBorderColor={theme.card}
            onChange={(sliderPct) => {
              const nextMins = Math.round(5 + (sliderPct / 100) * 55);
              onChangeMins(Math.max(5, Math.min(60, nextMins)));
            }}
          />
        ) : (
          <LinearBar pct={pct} fillColor={accent} trackColor={theme.pillBg} height={4} />
        )}
      </View>
    );
  },
);

const MediaInteractiveCard = React.memo(
  ({
    tile,
    tileIcon,
    accent,
    theme,
    showSkipControls,
    onOpenMediaControls,
  }: {
    tile: DeckTile;
    tileIcon: React.ReactNode;
    accent: string;
    theme: AppThemeColors;
    showSkipControls: boolean;
    onOpenMediaControls?: () => void;
  }) => {
    const media = useTelemetryStore((s) => s.media);
    const [scrubPct, setScrubPct] = useState<number | null>(null);
    const lastSeekSentMs = useRef(0);
    const clearScrubTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
      return () => {
        if (clearScrubTimer.current) clearTimeout(clearScrubTimer.current);
      };
    }, []);

    const hasDuration = Boolean(media && media.duration_ms > 0);
    const livePct =
      media && media.duration_ms > 0
        ? Math.min(100, Math.max(0, Math.round((media.position_ms / media.duration_ms) * 100)))
        : 0;
    const displayPct = scrubPct ?? livePct;
    const displayPosMs =
      media && media.duration_ms > 0 && scrubPct !== null
        ? Math.round((scrubPct / 100) * media.duration_ms)
        : (media?.position_ms ?? 0);

    const sendSeek = (pct: number, force = false) => {
      if (!media || media.duration_ms <= 0 || !media.can_seek) return;
      const now = Date.now();
      if (!force && now - lastSeekSentMs.current < 160) return;
      lastSeekSentMs.current = now;
      const position_ms = Math.round((pct / 100) * media.duration_ms);
      void deckClient.invokeAction("system.media_seek", {
        kind: "media_seek",
        position_ms,
      });
    };

    const isPlaying = Boolean(media?.playing);
    const badgeLabel = media ? media.source_app.toUpperCase() : "IDLE";
    const compactTrackLine = media
      ? media.artist
        ? `${media.title} · ${media.artist}`
        : media.title
      : "Nothing playing · Tap to open";

    return (
      <View
        style={[
          styles.tile,
          styles.mediaTilePad,
          {
            backgroundColor: theme.tile,
            borderColor: isPlaying ? `${accent}55` : theme.border,
          },
        ]}
      >
        <View style={[styles.accentRail, { backgroundColor: accent }]} />
        <View style={styles.headerRow}>
          <View style={[styles.iconChipCompact, { backgroundColor: `${accent}20` }]}>
            {tileIcon}
          </View>
          <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
            {tile.label}
          </Text>
          <View
            style={[
              styles.statePill,
              { backgroundColor: isPlaying ? `${accent}22` : theme.pillBg },
            ]}
          >
            <Text
              style={[styles.statePillText, { color: isPlaying ? accent : theme.muted }]}
              numberOfLines={1}
            >
              {badgeLabel}
            </Text>
          </View>
          {onOpenMediaControls && (
            <Pressable
              onPress={onOpenMediaControls}
              hitSlop={6}
              style={({ pressed }) => [
                styles.mediaOpenBtn,
                {
                  backgroundColor: pressed ? `${accent}28` : theme.pillBg,
                },
              ]}
            >
              <Maximize2 size={12} color={theme.textSecondary} />
            </Pressable>
          )}
        </View>

        {showSkipControls ? (
          <>
            <Pressable onPress={onOpenMediaControls} style={styles.mediaCompactTrackStrip}>
              <View style={styles.mediaCompactLineRow}>
                <Text
                  style={[styles.mediaCompactTitle, { color: media ? theme.text : theme.muted }]}
                  numberOfLines={1}
                >
                  {compactTrackLine}
                </Text>
                {hasDuration && (
                  <Text style={[styles.mediaTimeText, { color: theme.textSecondary }]}>
                    {formatMediaTime(displayPosMs)}/{formatMediaTime(media?.duration_ms ?? 0)}
                  </Text>
                )}
              </View>
              <LinearBar pct={displayPct} fillColor={accent} trackColor={theme.pillBg} height={3.5} />
            </Pressable>

            <View style={styles.mediaControlsCompact}>
              <Pressable
                style={({ pressed }) => [
                  styles.mediaBtnCompact,
                  {
                    backgroundColor: pressed ? theme.tilePressed : theme.pillBg,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => void deckClient.invokeAction("system.media_prev")}
              >
                <SkipBack size={15} color={theme.textSecondary} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.mediaPrimaryBtnCompact,
                  {
                    backgroundColor: pressed ? accent : `${accent}29`,
                    borderColor: `${accent}88`,
                  },
                ]}
                onPress={() => void deckClient.invokeAction("system.media_play_pause")}
              >
                {isPlaying ? (
                  <Pause size={16} color={accent} fill={`${accent}44`} />
                ) : (
                  <Play size={16} color={accent} fill={`${accent}44`} />
                )}
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.mediaBtnCompact,
                  {
                    backgroundColor: pressed ? theme.tilePressed : theme.pillBg,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => void deckClient.invokeAction("system.media_next")}
              >
                <SkipForward size={15} color={theme.textSecondary} />
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Pressable onPress={onOpenMediaControls} style={styles.nowPlayingMeta}>
              <View style={styles.nowPlayingTextCol}>
                <Text style={[styles.nowPlayingTitle, { color: theme.text }]} numberOfLines={1}>
                  {media ? media.title : "Nothing Playing"}
                </Text>
                <Text
                  style={[styles.nowPlayingArtist, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  {media?.artist
                    ? media.artist
                    : media
                      ? isPlaying
                        ? "Playing on PC · Tap to open"
                        : "Paused · Tap to open"
                      : "Play YouTube, Spotify or VLC on PC"}
                </Text>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.mediaInlinePlayBtn,
                  {
                    backgroundColor: pressed ? accent : `${accent}26`,
                    borderColor: `${accent}88`,
                  },
                ]}
                onPress={() => void deckClient.invokeAction("system.media_play_pause")}
              >
                {isPlaying ? (
                  <Pause size={15} color={accent} fill={`${accent}44`} />
                ) : (
                  <Play size={15} color={accent} fill={`${accent}44`} />
                )}
              </Pressable>
            </Pressable>

            <View style={styles.mediaScrubWrap}>
              <TouchSlider
                valuePct={displayPct}
                disabled={!media?.can_seek || !hasDuration}
                accent={accent}
                trackColor={theme.pillBg}
                thumbBorderColor={theme.card}
                onChange={(pct) => {
                  if (clearScrubTimer.current) {
                    clearTimeout(clearScrubTimer.current);
                    clearScrubTimer.current = null;
                  }
                  setScrubPct(pct);
                  sendSeek(pct, false);
                }}
                onCommit={(pct) => {
                  setScrubPct(pct);
                  sendSeek(pct, true);
                  clearScrubTimer.current = setTimeout(() => {
                    setScrubPct(null);
                  }, 350);
                }}
              />
              <View style={styles.mediaTimeRow}>
                <Text style={[styles.mediaTimeText, { color: theme.textSecondary }]}>
                  {hasDuration ? formatMediaTime(displayPosMs) : "--:--"}
                </Text>
                <Text style={[styles.mediaTimeText, { color: theme.muted }]}>
                  {hasDuration ? formatMediaTime(media?.duration_ms ?? 0) : "--:--"}
                </Text>
              </View>
            </View>
          </>
        )}
      </View>
    );
  },
);

function statusLabelForAi(
  summary?: AiUsageSummary,
): { label: string; tone: "active" | "limit" | "muted" } {
  if (!summary || summary.status === "unavailable") {
    return { label: "NO DATA", tone: "muted" };
  }
  if (summary.status === "rate_limited") {
    return { label: "LIMIT", tone: "limit" };
  }
  if (summary.status === "active") {
    return { label: "ACTIVE", tone: "active" };
  }
  return { label: "IDLE", tone: "muted" };
}

const AiUsageTileBody = React.memo(
  ({
    tool,
    accent,
    theme,
  }: {
    tool: "claude_code" | "codex";
    accent: string;
    theme: AppThemeColors;
  }) => {
    const item = useTelemetryStore((s) => s.aiUsage.find((u) => u.tool === tool));
    const toolName = tool === "claude_code" ? "Claude Code" : "Codex CLI";

    if (!item || item.status === "unavailable") {
      return (
        <View style={styles.metricBody}>
          <Text style={[styles.aiEmptyTitle, { color: theme.textSecondary }]}>
            No sessions yet
          </Text>
          <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={2}>
            Run {toolName} on PC to view 5h usage and session status
          </Text>
        </View>
      );
    }

    const barPct = item.rate_limit_pct ?? item.context_pct ?? null;
    const barLabel = item.rate_limit_pct !== null ? "5h Quota" : "Context";
    const barColor =
      barPct === null
        ? accent
        : barPct >= 90
          ? theme.danger
          : barPct >= 65
            ? "#F59E0B"
            : accent;

    return (
      <View style={styles.aiBody}>
        <View style={styles.aiTopStats}>
          <View style={styles.aiStatCol}>
            <Text style={[styles.aiBigStat, { color: theme.text }]}>
              {formatCompactTokens(item.tokens_5h)}
            </Text>
            <Text style={[styles.aiStatLabel, { color: theme.muted }]}>5h tokens</Text>
          </View>
          <View style={styles.aiStatCol}>
            <Text style={[styles.aiBigStat, { color: theme.text }]}>{item.turns_5h}</Text>
            <Text style={[styles.aiStatLabel, { color: theme.muted }]}>5h turns</Text>
          </View>
          <View style={styles.aiStatCol}>
            <Text style={[styles.aiBigStat, { color: theme.textSecondary }]}>
              {formatCompactTokens(item.tokens_today)}
            </Text>
            <Text style={[styles.aiStatLabel, { color: theme.muted }]}>Today</Text>
          </View>
        </View>

        {barPct !== null && (
          <View style={styles.aiBarWrap}>
            <View style={styles.listRow}>
              <Text style={[styles.aiBarLabel, { color: theme.textSecondary }]} numberOfLines={1}>
                {item.active_model ? `${barLabel} · ${item.active_model}` : barLabel}
              </Text>
              <Text style={[styles.aiBarPct, { color: barColor }]}>{Math.round(barPct)}%</Text>
            </View>
            <LinearBar pct={barPct} fillColor={barColor} trackColor={theme.pillBg} height={5} />
          </View>
        )}

        {barPct === null && item.active_model && (
          <Text style={[styles.aiModelLine, { color: theme.textSecondary }]} numberOfLines={1}>
            Model: {item.active_model}
          </Text>
        )}

        {item.reset_hint && (
          <View
            style={[
              styles.aiResetBanner,
              {
                backgroundColor:
                  item.status === "rate_limited" ? theme.dangerBg : theme.pillBg,
              },
            ]}
          >
            <Text
              style={[
                styles.aiResetText,
                {
                  color:
                    item.status === "rate_limited" ? theme.dangerText : theme.textSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {item.reset_hint}
            </Text>
          </View>
        )}
      </View>
    );
  },
);

const AiHeaderStatusPill = React.memo(
  ({
    tool,
    theme,
  }: {
    tool: "claude_code" | "codex";
    theme: AppThemeColors;
  }) => {
    const item = useTelemetryStore((s) => s.aiUsage.find((u) => u.tool === tool));
    const badge = statusLabelForAi(item);
    const pillBg =
      badge.tone === "limit"
        ? theme.dangerBg
        : badge.tone === "active"
          ? theme.successBg
          : theme.pillBg;
    const textColor =
      badge.tone === "limit"
        ? theme.dangerText
        : badge.tone === "active"
          ? theme.success
          : theme.muted;
    return (
      <View style={[styles.statePill, { backgroundColor: pillBg }]}>
        <Text style={[styles.statePillText, { color: textColor }]}>{badge.label}</Text>
      </View>
    );
  },
);

const AudioOutputCard = React.memo(
  ({
    tile,
    tileIcon,
    accent,
    theme,
  }: {
    tile: DeckTile;
    tileIcon: React.ReactNode;
    accent: string;
    theme: AppThemeColors;
  }) => {
    const outputs = useTelemetryStore((s) => s.audioOutputs);
    const activeDev = outputs.find((o) => o.is_default) ?? outputs[0];

    const cycleNext = () => {
      if (outputs.length < 2) return;
      const curIdx = outputs.findIndex((o) => o.is_default);
      const next = outputs[(curIdx + 1) % outputs.length];
      void deckClient.invokeAction("system.audio_output_set", {
        kind: "audio_output_set",
        device_id: next.id,
      });
    };

    return (
      <View
        style={[
          styles.tile,
          styles.mediaTilePad,
          { backgroundColor: theme.tile, borderColor: theme.border },
        ]}
      >
        <View style={[styles.accentRail, { backgroundColor: accent }]} />
        <View style={styles.headerRow}>
          <View style={[styles.iconChipCompact, { backgroundColor: `${accent}20` }]}>
            {tileIcon}
          </View>
          <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
            {tile.label}
          </Text>
          {outputs.length > 1 && (
            <Pressable
              onPress={cycleNext}
              style={({ pressed }) => [
                styles.statePill,
                { backgroundColor: pressed ? `${accent}33` : `${accent}22` },
              ]}
            >
              <Text style={[styles.statePillText, { color: accent }]}>CYCLE</Text>
            </Pressable>
          )}
        </View>

        {outputs.length === 0 ? (
          <View style={styles.metricBody}>
            <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
              No audio playback devices detected
            </Text>
          </View>
        ) : (
          <View style={styles.audioChipsWrap}>
            {outputs.slice(0, 3).map((dev) => {
              const selected = dev.is_default || dev.id === activeDev?.id;
              return (
                <Pressable
                  key={dev.id}
                  onPress={() =>
                    void deckClient.invokeAction("system.audio_output_set", {
                      kind: "audio_output_set",
                      device_id: dev.id,
                    })
                  }
                  style={({ pressed }) => [
                    styles.audioChip,
                    {
                      backgroundColor: selected
                        ? `${accent}26`
                        : pressed
                          ? theme.tilePressed
                          : theme.pillBg,
                      borderColor: selected ? accent : theme.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.portDot,
                      { backgroundColor: selected ? accent : theme.muted },
                    ]}
                  />
                  <Text
                    style={[
                      styles.audioChipText,
                      { color: selected ? theme.text : theme.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {dev.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    );
  },
);

const PortMonitorBody = React.memo(
  ({ theme }: { theme: AppThemeColors }) => {
    const ports = useTelemetryStore((s) => s.devPorts);
    if (ports.length === 0) {
      return (
        <View style={styles.metricBody}>
          <Text style={[styles.metricSub, { color: theme.muted }]}>
            Awaiting local port scan...
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.portsWrap}>
        {ports.slice(0, 8).map((p) => (
          <View
            key={p.port}
            style={[
              styles.portChip,
              {
                backgroundColor: p.open ? theme.successBg : theme.pillBg,
                borderColor: p.open ? `${theme.success}55` : theme.subtleBorder,
              },
            ]}
          >
            <View
              style={[
                styles.portDot,
                { backgroundColor: p.open ? theme.success : theme.muted },
              ]}
            />
            <Text
              style={[
                styles.portChipText,
                { color: p.open ? theme.text : theme.muted },
              ]}
              numberOfLines={1}
            >
              :{p.port}
            </Text>
          </View>
        ))}
      </View>
    );
  },
);

const PortHeaderPill = React.memo(({ theme }: { theme: AppThemeColors }) => {
  const ports = useTelemetryStore((s) => s.devPorts);
  const upCount = ports.filter((p) => p.open).length;
  return (
    <View
      style={[
        styles.statePill,
        { backgroundColor: upCount > 0 ? theme.successBg : theme.pillBg },
      ]}
    >
      <Text
        style={[
          styles.statePillText,
          { color: upCount > 0 ? theme.success : theme.muted },
        ]}
      >
        {upCount}/{ports.length} UP
      </Text>
    </View>
  );
});

const ObsControllerCard = React.memo(
  ({
    tile,
    tileIcon,
    accent,
    theme,
  }: {
    tile: DeckTile;
    tileIcon: React.ReactNode;
    accent: string;
    theme: AppThemeColors;
  }) => {
    const obs = useTelemetryStore((s) => s.obs);
    const connected = Boolean(obs?.connected);
    const badgeLabel = !obs
      ? "OFFLINE"
      : !connected
        ? "AUTH"
        : obs.streaming
          ? "LIVE"
          : obs.recording
            ? "REC"
            : "READY";
    const badgeBg =
      obs?.streaming
        ? theme.dangerBg
        : obs?.recording
          ? theme.warningBg
          : connected
            ? theme.successBg
            : theme.pillBg;
    const badgeColor =
      obs?.streaming
        ? theme.dangerText
        : obs?.recording
          ? theme.warning
          : connected
            ? theme.success
            : theme.muted;

    return (
      <View
        style={[
          styles.tile,
          styles.mediaTilePad,
          { backgroundColor: theme.tile, borderColor: obs?.streaming ? theme.danger : theme.border },
        ]}
      >
        <View
          style={[
            styles.accentRail,
            { backgroundColor: obs?.streaming ? theme.danger : accent },
          ]}
        />
        <View style={styles.headerRow}>
          <View style={[styles.iconChipCompact, { backgroundColor: `${accent}20` }]}>
            {tileIcon}
          </View>
          <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
            {tile.label}
          </Text>
          <View style={[styles.statePill, { backgroundColor: badgeBg }]}>
            <Text style={[styles.statePillText, { color: badgeColor }]}>{badgeLabel}</Text>
          </View>
        </View>

        {!connected ? (
          <View style={styles.metricBody}>
            <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={2}>
              {obs?.error ?? "Open OBS Studio (Tools -> WebSocket Server) on PC"}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.obsScenesRow}>
              {(obs?.scenes ?? []).slice(0, 3).map((scene) => {
                const active = obs?.current_scene === scene;
                return (
                  <Pressable
                    key={scene}
                    onPress={() =>
                      void deckClient.invokeAction("system.obs_control", {
                        kind: "obs_command",
                        op: "set_scene",
                        scene_name: scene,
                      })
                    }
                    style={({ pressed }) => [
                      styles.obsSceneChip,
                      {
                        backgroundColor: active
                          ? `${accent}28`
                          : pressed
                            ? theme.tilePressed
                            : theme.pillBg,
                        borderColor: active ? accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.obsSceneText,
                        { color: active ? theme.text : theme.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {scene}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.obsActionsRow}>
              <Pressable
                onPress={() =>
                  void deckClient.invokeAction("system.obs_control", {
                    kind: "obs_command",
                    op: "toggle_stream",
                    scene_name: null,
                  })
                }
                style={({ pressed }) => [
                  styles.obsActionBtn,
                  {
                    backgroundColor: obs?.streaming
                      ? theme.dangerBg
                      : pressed
                        ? theme.tilePressed
                        : theme.pillBg,
                    borderColor: obs?.streaming ? theme.danger : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.obsActionText,
                    { color: obs?.streaming ? theme.dangerText : theme.textSecondary },
                  ]}
                >
                  {obs?.streaming ? "Stop Stream" : "Stream"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  void deckClient.invokeAction("system.obs_control", {
                    kind: "obs_command",
                    op: "toggle_record",
                    scene_name: null,
                  })
                }
                style={({ pressed }) => [
                  styles.obsActionBtn,
                  {
                    backgroundColor: obs?.recording
                      ? theme.warningBg
                      : pressed
                        ? theme.tilePressed
                        : theme.pillBg,
                    borderColor: obs?.recording ? theme.warning : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.obsActionText,
                    { color: obs?.recording ? theme.warning : theme.textSecondary },
                  ]}
                >
                  {obs?.recording ? "Stop Rec" : "Record"}
                </Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    );
  },
);

const DockerMonitorCard = React.memo(
  ({
    tile,
    tileIcon,
    accent,
    theme,
  }: {
    tile: DeckTile;
    tileIcon: React.ReactNode;
    accent: string;
    theme: AppThemeColors;
  }) => {
    const containers = useTelemetryStore((s) => s.dockerContainers);
    const upCount = containers.filter((c) => c.state === "running").length;

    return (
      <View
        style={[
          styles.tile,
          styles.mediaTilePad,
          { backgroundColor: theme.tile, borderColor: theme.border },
        ]}
      >
        <View style={[styles.accentRail, { backgroundColor: accent }]} />
        <View style={styles.headerRow}>
          <View style={[styles.iconChipCompact, { backgroundColor: `${accent}20` }]}>
            {tileIcon}
          </View>
          <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
            {tile.label}
          </Text>
          <View
            style={[
              styles.statePill,
              { backgroundColor: upCount > 0 ? theme.successBg : theme.pillBg },
            ]}
          >
            <Text
              style={[
                styles.statePillText,
                { color: upCount > 0 ? theme.success : theme.muted },
              ]}
            >
              {upCount}/{containers.length} UP
            </Text>
          </View>
        </View>

        {containers.length === 0 ? (
          <View style={styles.metricBody}>
            <Text style={[styles.metricSub, { color: theme.muted }]} numberOfLines={1}>
              No local containers found
            </Text>
          </View>
        ) : (
          <View style={styles.audioChipsWrap}>
            {containers.slice(0, 2).map((c) => {
              const running = c.state === "running";
              return (
                <View key={c.id} style={styles.dockerRow}>
                  <View
                    style={[
                      styles.portDot,
                      { backgroundColor: running ? theme.success : theme.muted },
                    ]}
                  />
                  <Text style={[styles.dockerName, { color: theme.text }]} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Pressable
                    onPress={() =>
                      void deckClient.invokeAction("system.docker_control", {
                        kind: "docker_command",
                        container_id: c.id,
                        op: running ? "stop" : "start",
                      })
                    }
                    style={({ pressed }) => [
                      styles.dockerActionBtn,
                      {
                        backgroundColor: running
                          ? theme.dangerBg
                          : pressed
                            ? `${accent}30`
                            : `${accent}20`,
                        borderColor: running ? theme.dangerBorder : `${accent}66`,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dockerActionText,
                        { color: running ? theme.dangerText : accent },
                      ]}
                    >
                      {running ? "Stop" : "Start"}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </View>
    );
  },
);

export const TileRenderer = React.memo(
  ({
    tile,
    onOpenProcessKiller,
    onOpenNightClock,
    onOpenMediaControls,
    onOpenClipboardModal,
  }: TileRendererProps) => {
    const [volumePct, setVolumePct] = useState(50);
    const [brightnessPct, setBrightnessPct] = useState(65);
    const [pomoMins, setPomoMins] = useState(25);
    const [pomoRunning, setPomoRunning] = useState(false);
    const [pomoPhase, setPomoPhase] = useState<"focus" | "break">("focus");
    const [pomoSecs, setPomoSecs] = useState(25 * 60);
    const [swRunning, setSwRunning] = useState(false);
    const [swElapsedMs, setSwElapsedMs] = useState(0);

    const lastVolSentMs = useRef(0);
    const scaleAnim = useRef(new Animated.Value(1)).current;
    const iconPopAnim = useRef(new Animated.Value(1)).current;
    const theme = useAppTheme();
    const tileState = useDeckStore((s) => s.tileStates[tile.id]);
    const accent = tile.accent_hex || theme.accent;
    const isActive = Boolean(tileState?.active);
    const isMicAction = tile.action_id === "system.mic_mute";

    useEffect(() => {
      if (tile.widget !== "brightness_slider") return;
      void Brightness.getBrightnessAsync()
        .then((b) => {
          if (b >= 0) setBrightnessPct(Math.max(2, Math.min(100, Math.round(b * 100))));
        })
        .catch(() => {});
    }, [tile.widget]);

    useEffect(() => {
      if (tile.widget !== "pomodoro_timer" || !pomoRunning) return;
      const timer = setInterval(() => {
        setPomoSecs((prev) => {
          if (prev > 1) return prev - 1;
          const nextPhase = pomoPhase === "focus" ? "break" : "focus";
          setPomoPhase(nextPhase);
          return nextPhase === "focus" ? pomoMins * 60 : 5 * 60;
        });
      }, 1000);
      return () => clearInterval(timer);
    }, [tile.widget, pomoRunning, pomoPhase, pomoMins]);

    useEffect(() => {
      if (tile.widget !== "stopwatch_timer" || !swRunning) return;
      const timer = setInterval(() => {
        setSwElapsedMs((prev) => prev + 100);
      }, 100);
      return () => clearInterval(timer);
    }, [tile.widget, swRunning]);

    const animatePress = (down: boolean) => {
      Animated.spring(scaleAnim, {
        toValue: down ? 0.96 : 1,
        useNativeDriver: true,
        speed: 45,
        bounciness: 4,
      }).start();
    };

    const sendVolume = (pct: number, force = false) => {
      const now = Date.now();
      if (!force && now - lastVolSentMs.current < 85) return;
      lastVolSentMs.current = now;
      void deckClient.invokeAction("system.volume_set", {
        kind: "volume_set",
        level_pct: pct,
      });
    };

    const applyPhoneBrightness = (pct: number) => {
      const clamped = Math.max(2, Math.min(100, pct));
      setBrightnessPct(clamped);
      void Brightness.setBrightnessAsync(clamped / 100).catch(() => {});
    };

    const tileIcon = resolveTileIcon(
      tile.icon,
      tile.widget,
      isActive ? theme.danger : accent,
      17,
      isMicAction,
      isActive,
    );

    if (tile.widget === "media_controller" || tile.widget === "now_playing") {
      return (
        <MediaInteractiveCard
          tile={tile}
          tileIcon={tileIcon}
          accent={accent}
          theme={theme}
          showSkipControls={tile.widget === "media_controller"}
          onOpenMediaControls={onOpenMediaControls}
        />
      );
    }

    if (tile.widget === "audio_output_switcher") {
      return <AudioOutputCard tile={tile} tileIcon={tileIcon} accent={accent} theme={theme} />;
    }

    if (tile.widget === "obs_controller") {
      return <ObsControllerCard tile={tile} tileIcon={tileIcon} accent={accent} theme={theme} />;
    }

    if (tile.widget === "docker_monitor") {
      return <DockerMonitorCard tile={tile} tileIcon={tileIcon} accent={accent} theme={theme} />;
    }

    if (tile.widget === "volume_slider") {
      const isMuted = Boolean(tileState?.active);
      const step = (delta: number) => {
        const next = Math.max(0, Math.min(100, volumePct + delta));
        setVolumePct(next);
        sendVolume(next, true);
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
          <View
            style={[styles.accentRail, { backgroundColor: isMuted ? theme.danger : accent }]}
          />
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => void deckClient.invokeAction("system.mute")}
              style={[
                styles.iconChip,
                { backgroundColor: isMuted ? `${theme.danger}24` : `${accent}20` },
              ]}
            >
              {isMuted ? <VolumeX size={16} color={theme.danger} /> : tileIcon}
            </Pressable>
            <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
              {tile.label}
            </Text>
            <Pressable onPress={() => void deckClient.invokeAction("system.mute")}>
              <Text
                style={[
                  styles.volBadge,
                  { color: isMuted ? theme.dangerText : accent },
                ]}
              >
                {isMuted ? "MUTED" : `${volumePct}%`}
              </Text>
            </Pressable>
          </View>

          <View style={styles.sliderWrap}>
            <TouchSlider
              valuePct={isMuted ? 0 : volumePct}
              accent={isMuted ? theme.danger : accent}
              trackColor={theme.pillBg}
              thumbBorderColor={theme.card}
              onChange={(pct) => {
                setVolumePct(pct);
                sendVolume(pct, false);
              }}
              onCommit={(pct) => {
                setVolumePct(pct);
                sendVolume(pct, true);
              }}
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
                <VolumeX size={14} color={isMuted ? "#FFFFFF" : theme.dangerText} />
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

    if (tile.widget === "brightness_slider") {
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
            <Text style={[styles.volBadge, { color: accent }]}>{brightnessPct}%</Text>
          </View>

          <View style={styles.sliderWrap}>
            <TouchSlider
              valuePct={brightnessPct}
              minPct={2}
              accent={accent}
              trackColor={theme.pillBg}
              thumbBorderColor={theme.card}
              onChange={(pct) => applyPhoneBrightness(pct)}
              onCommit={(pct) => applyPhoneBrightness(pct)}
            />

            <View style={styles.volControls}>
              {[20, 55, 100].map((preset) => (
                <Pressable
                  key={preset}
                  style={({ pressed }) => [
                    styles.volStepBtn,
                    {
                      backgroundColor:
                        Math.abs(brightnessPct - preset) <= 4
                          ? `${accent}26`
                          : pressed
                            ? theme.tilePressed
                            : theme.pillBg,
                    },
                  ]}
                  onPress={() => applyPhoneBrightness(preset)}
                >
                  <Text
                    style={[
                      styles.presetMiniText,
                      { color: Math.abs(brightnessPct - preset) <= 4 ? accent : theme.textSecondary },
                    ]}
                  >
                    {preset}%
                  </Text>
                </Pressable>
              ))}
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
      tile.widget === "system_overview" ||
      tile.widget === "clock_badge" ||
      tile.widget === "analog_clock" ||
      tile.widget === "companion_bot" ||
      tile.widget === "claude_usage" ||
      tile.widget === "codex_usage" ||
      tile.widget === "port_monitor";

    const handlePress = () => {
      iconPopAnim.setValue(0.75);
      Animated.spring(iconPopAnim, {
        toValue: 1,
        friction: 4,
        tension: 160,
        useNativeDriver: true,
      }).start();
      if (tile.widget === "process_killer") {
        onOpenProcessKiller();
        return;
      }
      if (tile.widget === "battery_health") {
        onOpenNightClock?.();
        return;
      }
      if (
        tile.widget === "clipboard_snippet" &&
        (!tile.action_id || tile.action_id === "system.clipboard_copy")
      ) {
        onOpenClipboardModal?.();
        return;
      }
      if (tile.widget === "pomodoro_timer") {
        setPomoRunning((r) => !r);
      }
      if (tile.widget === "stopwatch_timer") {
        setSwRunning((r) => !r);
      }
      if (tile.action_id) {
        void deckClient.invokeAction(tile.action_id);
      }
    };

    const handleLongPress = () => {
      if (tile.widget === "pomodoro_timer") {
        setPomoRunning(false);
        setPomoPhase("focus");
        setPomoSecs(pomoMins * 60);
      } else if (tile.widget === "stopwatch_timer") {
        setSwRunning(false);
        setSwElapsedMs(0);
      } else if (tile.widget === "clipboard_snippet") {
        onOpenClipboardModal?.();
      }
    };

    const borderColor = isActive
      ? theme.danger
      : tile.widget === "toggle_button" && tileState?.active === false
        ? `${theme.success}77`
        : theme.border;

    const surfaceColor = isActive ? theme.dangerBg : theme.tile;

    const swTotalSecs = Math.floor(swElapsedMs / 1000);
    const swMins = Math.floor(swTotalSecs / 60);
    const swRemSecs = swTotalSecs % 60;
    const swTenths = Math.floor((swElapsedMs % 1000) / 100);
    const swDisplay = `${String(swMins).padStart(2, "0")}:${String(swRemSecs).padStart(2, "0")}.${swTenths}`;

    return (
      <Animated.View style={[styles.animWrap, { transform: [{ scale: scaleAnim }] }]}>
        <Pressable
          disabled={isPassive && !tile.action_id && tile.widget !== "companion_bot"}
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
            <Animated.View
              style={[
                styles.iconChip,
                {
                  backgroundColor: isActive ? `${theme.danger}24` : `${accent}1E`,
                  transform: [{ scale: iconPopAnim }],
                },
              ]}
            >
              {tile.widget === "battery_health" ? (
                useHealthStore.getState().isCharging ? (
                  <BatteryCharging size={16} color={theme.success} />
                ) : (
                  tileIcon
                )
              ) : (
                tileIcon
              )}
            </Animated.View>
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
            {tile.widget === "claude_usage" && (
              <AiHeaderStatusPill tool="claude_code" theme={theme} />
            )}
            {tile.widget === "codex_usage" && (
              <AiHeaderStatusPill tool="codex" theme={theme} />
            )}
            {tile.widget === "port_monitor" && <PortHeaderPill theme={theme} />}
          </View>

          {tile.widget === "cpu_gauge" && <CpuGaugeBody accent={accent} theme={theme} />}
          {tile.widget === "ram_gauge" && <RamGaugeBody accent={accent} theme={theme} />}
          {tile.widget === "gpu_gauge" && <GpuGaugeBody accent={accent} theme={theme} />}
          {tile.widget === "network_meter" && <NetMeterBody theme={theme} />}
          {tile.widget === "system_overview" && (
            <SystemOverviewBody accent={accent} theme={theme} />
          )}
          {tile.widget === "disk_list" && <DiskListBody theme={theme} accent={accent} />}
          {tile.widget === "process_killer" && <ProcessPreviewBody theme={theme} accent={accent} />}
          {tile.widget === "clock_badge" && <ClockTileBody accent={accent} theme={theme} />}
          {tile.widget === "analog_clock" && (
            <AnalogClockTileBody accent={accent} theme={theme} />
          )}
          {tile.widget === "companion_bot" && <CompanionBotBody accent={accent} theme={theme} />}
          {tile.widget === "battery_health" && <BatteryHealthBody accent={accent} theme={theme} />}
          {tile.widget === "claude_usage" && (
            <AiUsageTileBody tool="claude_code" accent={accent} theme={theme} />
          )}
          {tile.widget === "codex_usage" && (
            <AiUsageTileBody tool="codex" accent={accent} theme={theme} />
          )}
          {tile.widget === "port_monitor" && <PortMonitorBody theme={theme} />}
          {tile.widget === "stopwatch_timer" && (
            <View style={styles.metricBody}>
              <Text style={[styles.clockVal, { color: swRunning ? accent : theme.text }]}>
                {swDisplay}
              </Text>
              <Text style={[styles.metricSub, { color: swRunning ? accent : theme.muted }]}>
                {swRunning ? "RUNNING · Tap pause" : "Tap start · Hold reset"}
              </Text>
            </View>
          )}
          {tile.widget === "pomodoro_timer" && (
            <PomodoroTileBody
              accent={accent}
              theme={theme}
              running={pomoRunning}
              phase={pomoPhase}
              secondsLeft={pomoSecs}
              focusMins={pomoMins}
              onChangeMins={(m) => {
                setPomoMins(m);
                setPomoSecs(m * 60);
              }}
            />
          )}

          {(tile.widget === "action_button" ||
            tile.widget === "toggle_button" ||
            tile.widget === "clipboard_snippet") && (
            <View style={styles.actionFooter}>
              <Text
                style={[styles.actionHint, { color: isActive ? theme.dangerText : theme.muted }]}
                numberOfLines={1}
              >
                {tile.widget === "clipboard_snippet"
                  ? tile.action_id && tile.action_id !== "system.clipboard_copy"
                    ? "Tap to copy · Hold edit"
                    : "Tap to type & send"
                  : tileState?.badge_text ??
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
  },
);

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
  analogRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  gaugeTextCol: {
    flex: 1,
    justifyContent: "flex-end",
  },
  metricBody: {
    justifyContent: "flex-end",
    gap: 2,
  },
  metricValue: {
    fontSize: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  clockVal: {
    fontSize: 21,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  analogDigital: {
    fontSize: 17,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  companionMood: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.5,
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
  sliderWrap: {
    gap: 5,
  },
  sliderHitArea: {
    height: 26,
    justifyContent: "center",
    position: "relative",
  },
  sliderTrack: {
    height: 8,
    borderRadius: 99,
    overflow: "hidden",
  },
  sliderFill: {
    height: "100%",
    borderRadius: 99,
  },
  sliderThumb: {
    position: "absolute",
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2.5,
    elevation: 4,
  },
  sliderTooltip: {
    position: "absolute",
    top: -20,
    minWidth: 34,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
    alignItems: "center",
    transform: [{ translateX: -17 }],
    elevation: 6,
  },
  sliderTooltipText: {
    color: "#FFFFFF",
    fontSize: 9.5,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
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
  overviewBody: {
    justifyContent: "flex-end",
  },
  overviewGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  overviewCell: {
    width: "46%",
    flexGrow: 1,
    gap: 3,
  },
  overviewKey: {
    fontSize: 10,
    fontWeight: "700",
  },
  overviewNum: {
    fontSize: 11.5,
    fontWeight: "800",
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
  volControls: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
  },
  volStepBtn: {
    flex: 1,
    height: 28,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  volMuteBtn: {
    flex: 1,
    height: 28,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  volStepText: {
    fontSize: 16,
    fontWeight: "700",
  },
  presetMiniText: {
    fontSize: 10,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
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
  nowPlayingMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 2,
  },
  nowPlayingTextCol: {
    flex: 1,
    gap: 1,
  },
  nowPlayingTitle: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  nowPlayingArtist: {
    fontSize: 11.5,
    fontWeight: "500",
  },
  mediaInlinePlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  mediaScrubWrap: {
    gap: 2,
  },
  mediaTimeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  mediaTimeText: {
    fontSize: 10,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  mediaTilePad: {
    paddingVertical: 8,
  },
  iconChipCompact: {
    width: 24,
    height: 24,
    borderRadius: 7,
    justifyContent: "center",
    alignItems: "center",
  },
  mediaOpenBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  mediaCompactTrackStrip: {
    gap: 4,
    justifyContent: "center",
  },
  mediaCompactLineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  mediaCompactTitle: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: "600",
  },
  mediaControlsCompact: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
    gap: 8,
  },
  mediaBtnCompact: {
    flex: 1,
    maxWidth: 68,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  mediaPrimaryBtnCompact: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  aiBody: {
    gap: 6,
    marginTop: 4,
    justifyContent: "center",
    flex: 1,
  },
  aiEmptyTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  aiTopStats: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 6,
  },
  aiStatCol: {
    flex: 1,
  },
  aiBigStat: {
    fontSize: 16,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  aiStatLabel: {
    fontSize: 10,
    fontWeight: "600",
  },
  aiBarWrap: {
    gap: 3,
  },
  aiBarLabel: {
    fontSize: 10.5,
    fontWeight: "600",
    flex: 1,
  },
  aiBarPct: {
    fontSize: 10.5,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  aiModelLine: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  aiResetBanner: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  aiResetText: {
    fontSize: 10,
    fontWeight: "700",
  },
  audioChipsWrap: {
    gap: 4,
    justifyContent: "center",
    flex: 1,
  },
  audioChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  audioChipText: {
    fontSize: 11,
    fontWeight: "700",
    flex: 1,
  },
  portsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    alignContent: "center",
    flex: 1,
  },
  portChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
  },
  portDot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  portChipText: {
    fontSize: 10.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  obsScenesRow: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
  },
  obsSceneChip: {
    flex: 1,
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 4,
    alignItems: "center",
  },
  obsSceneText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  obsActionsRow: {
    flexDirection: "row",
    gap: 6,
  },
  obsActionBtn: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 5,
    alignItems: "center",
  },
  obsActionText: {
    fontSize: 10.5,
    fontWeight: "800",
  },
  dockerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dockerName: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: "700",
  },
  dockerActionBtn: {
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  dockerActionText: {
    fontSize: 10,
    fontWeight: "800",
  },
});
