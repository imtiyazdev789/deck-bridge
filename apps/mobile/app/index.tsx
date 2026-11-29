import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { loadCredentials } from "../storage/auth";
import { deckClient } from "../services/deckClient";
import { BridgeMascot } from "../components/BridgeMascot";

const SPLASH_HOLD_MS = 1050;

export default function IndexScreen() {
  const router = useRouter();
  const [statusText, setStatusText] = useState("Waking bridge...");
  const hasNavigatedRef = useRef(false);
  const targetRouteRef = useRef<"/deck" | "/pair" | null>(null);

  const heroFade = useRef(new Animated.Value(0)).current;
  const heroScale = useRef(new Animated.Value(0.84)).current;
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const barSweep = useRef(new Animated.Value(0)).current;
  const exitFade = useRef(new Animated.Value(1)).current;
  const exitScale = useRef(new Animated.Value(1)).current;

  const navigateAway = (route: "/deck" | "/pair") => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;
    Animated.parallel([
      Animated.timing(exitFade, {
        toValue: 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(exitScale, {
        toValue: 1.04,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      router.replace(route);
    });
  };

  useEffect(() => {
    const enterAnim = Animated.parallel([
      Animated.timing(heroFade, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(heroScale, {
        toValue: 1,
        friction: 6,
        tension: 85,
        useNativeDriver: true,
      }),
    ]);

    const ringLoop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(ring1, {
            toValue: 1,
            duration: 1400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(ring1, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(450),
          Animated.timing(ring2, {
            toValue: 1,
            duration: 1400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(ring2, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
      ]),
    );

    const barLoop = Animated.loop(
      Animated.timing(barSweep, {
        toValue: 1,
        duration: 1050,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );

    enterAnim.start();
    ringLoop.start();
    barLoop.start();

    let mounted = true;
    let holdElapsed = false;

    const timer = setTimeout(() => {
      holdElapsed = true;
      if (mounted && targetRouteRef.current) {
        navigateAway(targetRouteRef.current);
      }
    }, SPLASH_HOLD_MS);

    void (async () => {
      const creds = await loadCredentials();
      if (!mounted) return;
      if (creds) {
        setStatusText(`Connecting to ${creds.hostName || "PC"}...`);
        deckClient.connectWithCredentials(creds);
        targetRouteRef.current = "/deck";
      } else {
        setStatusText("Ready to pair computer");
        targetRouteRef.current = "/pair";
      }
      if (holdElapsed && targetRouteRef.current) {
        navigateAway(targetRouteRef.current);
      }
    })();

    return () => {
      mounted = false;
      clearTimeout(timer);
      enterAnim.stop();
      ringLoop.stop();
      barLoop.stop();
    };
  }, []);

  const ring1Style = {
    opacity: ring1.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.42, 0.24, 0] }),
    transform: [{ scale: ring1.interpolate({ inputRange: [0, 1], outputRange: [0.85, 2.05] }) }],
  };
  const ring2Style = {
    opacity: ring2.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.32, 0.16, 0] }),
    transform: [{ scale: ring2.interpolate({ inputRange: [0, 1], outputRange: [0.85, 2.05] }) }],
  };
  const barTranslate = barSweep.interpolate({
    inputRange: [0, 1],
    outputRange: [-72, 168],
  });

  return (
    <Pressable
      style={styles.root}
      onPress={() => {
        if (targetRouteRef.current) navigateAway(targetRouteRef.current);
      }}
    >
      <Animated.View
        style={[
          styles.hero,
          {
            opacity: Animated.multiply(heroFade, exitFade),
            transform: [{ scale: Animated.multiply(heroScale, exitScale) }],
          },
        ]}
      >
        <View style={styles.ringsBox}>
          <Animated.View style={[styles.sonarRing, ring1Style]} />
          <Animated.View style={[styles.sonarRing, styles.sonarRingAlt, ring2Style]} />
          <BridgeMascot mood="live" size={96} />
        </View>

        <Text style={styles.brand}>DeckBridge</Text>
        <Text style={styles.tagline}>Customizable Wireless Control Deck</Text>

        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              { transform: [{ translateX: barTranslate }] },
            ]}
          />
        </View>

        <Text style={styles.sub}>{statusText}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#040711",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  hero: {
    alignItems: "center",
  },
  ringsBox: {
    width: 140,
    height: 140,
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  sonarRing: {
    position: "absolute",
    width: 108,
    height: 108,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#38BDF8",
    backgroundColor: "rgba(56, 189, 248, 0.08)",
  },
  sonarRingAlt: {
    borderColor: "#22C55E",
    backgroundColor: "rgba(34, 197, 94, 0.06)",
  },
  brand: {
    marginTop: 14,
    color: "#F8FAFC",
    fontSize: 25,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  tagline: {
    marginTop: 4,
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  progressTrack: {
    marginTop: 18,
    width: 168,
    height: 4,
    borderRadius: 99,
    backgroundColor: "rgba(148, 163, 184, 0.16)",
    overflow: "hidden",
  },
  progressFill: {
    width: 72,
    height: "100%",
    borderRadius: 99,
    backgroundColor: "#38BDF8",
  },
  sub: {
    marginTop: 12,
    color: "#64748B",
    fontSize: 11.5,
    fontWeight: "600",
  },
});
