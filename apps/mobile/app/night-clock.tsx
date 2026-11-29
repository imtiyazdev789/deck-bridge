import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Brightness from "expo-brightness";
import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { useConnectionStore, useDeckStore, useHealthStore } from "../store/useDeckStore";

export default function NightClockScreen() {
  useKeepAwake();
  const router = useRouter();
  const dimFloor = useDeckStore((s) => s.prefs.dimBrightnessFloor);
  const batteryPct = useHealthStore((s) => s.batteryPct);
  const status = useConnectionStore((s) => s.status);
  const [now, setNow] = useState(() => new Date());
  const [shift, setShift] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let previousBrightness = 0.5;
    void (async () => {
      try {
        const cur = await Brightness.getBrightnessAsync();
        if (cur > 0.12) {
          previousBrightness = cur;
        }
        await Brightness.setBrightnessAsync(Math.max(0.02, Math.min(0.25, dimFloor)));
      } catch {
        // Ignore if brightness permission missing.
      }
    })();

    const clockTimer = setInterval(() => setNow(new Date()), 15_000);
    // Subtle OLED pixel-shift every 60s
    const shiftTimer = setInterval(() => {
      setShift({
        x: Math.round((Math.random() - 0.5) * 24),
        y: Math.round((Math.random() - 0.5) * 16),
      });
    }, 60_000);

    return () => {
      clearInterval(clockTimer);
      clearInterval(shiftTimer);
      void Brightness.setBrightnessAsync(Math.max(0.2, previousBrightness)).catch(() => {});
    };
  }, [dimFloor]);

  const handleDismiss = () => {
    useHealthStore.getState().dismissNightClock(5 * 60_000);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/deck");
    }
  };

  const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dateStr = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  const isLive = status === "connected";

  return (
    <Pressable style={styles.root} onPress={handleDismiss}>
      <View
        pointerEvents="none"
        style={{
          transform: [{ translateX: shift.x }, { translateY: shift.y }],
          alignItems: "center",
        }}
      >
        <Text style={styles.clock}>{timeStr}</Text>
        <View style={styles.metaRow}>
          <View
            style={[
              styles.dot,
              { backgroundColor: isLive ? "#22C55E" : "#52525B" },
            ]}
          />
          <Text style={styles.meta}>
            {dateStr} · {batteryPct}% · {isLive ? "Live" : "Standby"}
          </Text>
        </View>
        <Text style={styles.hint}>Tap anywhere to return to Deck</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: "100%",
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
  },
  clock: {
    color: "#71717A",
    fontSize: 88,
    fontWeight: "200",
    letterSpacing: 4,
    fontVariant: ["tabular-nums"],
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  meta: {
    color: "#52525B",
    fontSize: 13,
    fontWeight: "600",
  },
  hint: {
    color: "#52525B",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 22,
  },
});
