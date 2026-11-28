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
        previousBrightness = await Brightness.getBrightnessAsync();
        await Brightness.setBrightnessAsync(Math.max(0.01, Math.min(0.25, dimFloor)));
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
      void Brightness.setBrightnessAsync(previousBrightness).catch(() => {});
    };
  }, [dimFloor]);

  const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dateStr = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

  return (
    <Pressable style={styles.root} onPress={() => router.back()}>
      <View style={{ transform: [{ translateX: shift.x }, { translateY: shift.y }], alignItems: "center" }}>
        <Text style={styles.clock}>{timeStr}</Text>
        <Text style={styles.meta}>
          {dateStr} • Battery {batteryPct}% • {status === "connected" ? "Live" : "Standby"}
        </Text>
        <Text style={styles.hint}>Tap anywhere to return to Deck</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
  },
  clock: {
    color: "#3F3F46",
    fontSize: 82,
    fontWeight: "200",
    letterSpacing: 4,
  },
  meta: {
    color: "#27272A",
    fontSize: 13,
    marginTop: 8,
  },
  hint: {
    color: "#18181B",
    fontSize: 11,
    marginTop: 18,
  },
});
