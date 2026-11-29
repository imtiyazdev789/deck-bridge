import React, { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import { Moon, X } from "lucide-react-native";
import { BridgeMascot, type MascotMood } from "./BridgeMascot";
import { useAppTheme } from "../hooks/useAppTheme";
import { useTelemetryStore } from "../store/useDeckStore";

interface AnalogClockDialProps {
  date: Date;
  size?: number;
  accent: string;
  faceColor: string;
  rimColor: string;
  handColor: string;
  showSeconds?: boolean;
}

export const AnalogClockDial = React.memo(
  ({
    date,
    size = 24,
    accent,
    faceColor,
    rimColor,
    handColor,
    showSeconds = true,
  }: AnalogClockDialProps) => {
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - Math.max(1.5, size * 0.05);

    const hours = date.getHours() % 12;
    const minutes = date.getMinutes();
    const seconds = date.getSeconds();

    const hourAngle = (hours + minutes / 60) * 30 - 90;
    const minAngle = (minutes + seconds / 60) * 6 - 90;
    const secAngle = seconds * 6 - 90;

    const toPoint = (deg: number, len: number) => {
      const rad = (deg * Math.PI) / 180;
      return {
        x: cx + Math.cos(rad) * len,
        y: cy + Math.sin(rad) * len,
      };
    };

    const hEnd = toPoint(hourAngle, radius * 0.5);
    const mEnd = toPoint(minAngle, radius * 0.72);
    const sEnd = toPoint(secAngle, radius * 0.8);

    return (
      <Svg width={size} height={size}>
        <Circle
          cx={cx}
          cy={cy}
          r={radius}
          fill={faceColor}
          stroke={rimColor}
          strokeWidth={size >= 60 ? 2 : 1.4}
        />

        {size >= 36 &&
          [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
            const major = deg % 90 === 0;
            const inner = toPoint(deg - 90, radius * (major ? 0.78 : 0.86));
            const outer = toPoint(deg - 90, radius * 0.93);
            return (
              <Line
                key={deg}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={major ? accent : rimColor}
                strokeWidth={major ? Math.max(1.5, size * 0.025) : Math.max(1, size * 0.015)}
                strokeLinecap="round"
              />
            );
          })}

        <Line
          x1={cx}
          y1={cy}
          x2={hEnd.x}
          y2={hEnd.y}
          stroke={handColor}
          strokeWidth={size >= 60 ? 3.2 : 1.8}
          strokeLinecap="round"
        />
        <Line
          x1={cx}
          y1={cy}
          x2={mEnd.x}
          y2={mEnd.y}
          stroke={handColor}
          strokeWidth={size >= 60 ? 2.2 : 1.4}
          strokeLinecap="round"
        />
        {showSeconds && (
          <Line
            x1={cx}
            y1={cy}
            x2={sEnd.x}
            y2={sEnd.y}
            stroke={accent}
            strokeWidth={size >= 60 ? 1.5 : 1}
            strokeLinecap="round"
          />
        )}
        <Circle cx={cx} cy={cy} r={size >= 60 ? 3.2 : 1.6} fill={accent} />
      </Svg>
    );
  },
);

export const MainClockPill = React.memo(
  ({ onPress, showDate = true }: { onPress: () => void; showDate?: boolean }) => {
    const theme = useAppTheme();
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
      const id = setInterval(() => setNow(new Date()), 1000);
      return () => clearInterval(id);
    }, []);

    const timeStr = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const dateStr = now.toLocaleDateString([], {
      weekday: "short",
      day: "numeric",
    });

    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.clockPill,
          {
            backgroundColor: pressed ? theme.tilePressed : theme.card,
            borderColor: theme.border,
          },
        ]}
      >
        <AnalogClockDial
          date={now}
          size={20}
          accent={theme.accent}
          faceColor={theme.surface}
          rimColor={theme.border}
          handColor={theme.text}
        />
        <Text style={[styles.clockPillTime, { color: theme.text }]}>{timeStr}</Text>
        {showDate && (
          <Text style={[styles.clockPillDate, { color: theme.muted }]}>{dateStr}</Text>
        )}
      </Pressable>
    );
  },
);

export function DeskClockModal({
  visible,
  onClose,
  onOpenNightClock,
  mascotMood,
}: {
  visible: boolean;
  onClose: () => void;
  onOpenNightClock: () => void;
  mascotMood: MascotMood;
}) {
  const theme = useAppTheme();
  const [now, setNow] = useState(() => new Date());
  const [use24h, setUse24h] = useState(false);
  const popScale = useRef(new Animated.Value(0.9)).current;
  const popOpacity = useRef(new Animated.Value(0)).current;

  const cpu = useTelemetryStore((s) => s.cpuLoadPct);
  const ramUsed = useTelemetryStore((s) => s.ramUsedMb);
  const ramTotal = useTelemetryStore((s) => s.ramTotalMb);

  useEffect(() => {
    if (!visible) return;
    setNow(new Date());
    popScale.setValue(0.9);
    popOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(popScale, {
        toValue: 1,
        friction: 6,
        tension: 120,
        useNativeDriver: true,
      }),
      Animated.timing(popOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [visible, popScale, popOpacity]);

  const timeMain = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: !use24h,
  });
  const dateFull = now.toLocaleDateString([], {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
  const ramPct = ramTotal > 0 ? Math.round((ramUsed / ramTotal) * 100) : 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.modalBackdrop }]} onPress={onClose}>
        <Animated.View
          style={[
            styles.modalCard,
            {
              backgroundColor: theme.card,
              borderColor: theme.border,
              opacity: popOpacity,
              transform: [{ scale: popScale }],
            },
          ]}
        >
          <Pressable onPress={(e) => e.stopPropagation()} style={styles.modalInner}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: theme.accent }]}>
              DECK CLOCK & COMPANION
            </Text>
            <View style={styles.modalHeaderBtns}>
              <Pressable
                onPress={() => setUse24h((v) => !v)}
                style={[
                  styles.formatBtn,
                  { backgroundColor: theme.pillBg, borderColor: theme.subtleBorder },
                ]}
              >
                <Text style={[styles.formatText, { color: theme.textSecondary }]}>
                  {use24h ? "24H" : "12H"}
                </Text>
              </Pressable>
              <Pressable
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: theme.pillBg }]}
              >
                <X size={16} color={theme.muted} />
              </Pressable>
            </View>
          </View>

          <View style={styles.showcaseRow}>
            <View style={styles.analogWrap}>
              <AnalogClockDial
                date={now}
                size={104}
                accent={theme.accent}
                faceColor={theme.surface}
                rimColor={theme.border}
                handColor={theme.text}
              />
            </View>

            <View style={styles.digitalCol}>
              <Text style={[styles.bigTime, { color: theme.text }]}>{timeMain}</Text>
              <Text style={[styles.bigDate, { color: theme.textSecondary }]}>{dateFull}</Text>
              <View style={styles.statsChips}>
                <View style={[styles.statPill, { backgroundColor: theme.pillBg }]}>
                  <Text style={[styles.statText, { color: theme.accent }]}>
                    CPU {cpu.toFixed(0)}%
                  </Text>
                </View>
                <View style={[styles.statPill, { backgroundColor: theme.pillBg }]}>
                  <Text style={[styles.statText, { color: theme.textSecondary }]}>
                    RAM {ramPct}%
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.mascotBox}>
              <BridgeMascot mood={mascotMood} size={74} showBubble />
            </View>
          </View>

          <Pressable
            onPress={() => {
              onClose();
              onOpenNightClock();
            }}
            style={[
              styles.nightClockBtn,
              { backgroundColor: theme.accentSoft, borderColor: `${theme.accent}55` },
            ]}
          >
            <Moon size={15} color={theme.accent} />
            <Text style={[styles.nightClockBtnText, { color: theme.accent }]}>
              Switch to OLED Night Clock
            </Text>
          </Pressable>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  clockPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  clockPillTime: {
    fontSize: 11.5,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  clockPillDate: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 540,
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  modalInner: {
    gap: 16,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.9,
  },
  modalHeaderBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  formatBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  formatText: {
    fontSize: 11,
    fontWeight: "700",
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  showcaseRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
  },
  analogWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  digitalCol: {
    flex: 1,
    gap: 4,
  },
  bigTime: {
    fontSize: 28,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.5,
  },
  bigDate: {
    fontSize: 13,
    fontWeight: "600",
  },
  statsChips: {
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
  },
  statPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  statText: {
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  mascotBox: {
    alignItems: "center",
    justifyContent: "center",
  },
  nightClockBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  nightClockBtnText: {
    fontSize: 13,
    fontWeight: "700",
  },
});
