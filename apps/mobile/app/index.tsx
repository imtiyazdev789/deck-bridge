import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { loadCredentials } from "../storage/auth";
import { deckClient } from "../services/deckClient";
import { BridgeMascot } from "../components/BridgeMascot";

export default function IndexScreen() {
  const router = useRouter();
  const fade = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 380,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 6,
        tension: 90,
        useNativeDriver: true,
      }),
    ]).start();

    void (async () => {
      const creds = await loadCredentials();
      if (creds) {
        deckClient.connectWithCredentials(creds);
        router.replace("/deck");
      } else {
        router.replace("/pair");
      }
    })();
  }, [router, fade, scale]);

  return (
    <View style={styles.root}>
      <Animated.View
        style={[
          styles.hero,
          { opacity: fade, transform: [{ scale }] },
        ]}
      >
        <BridgeMascot mood="live" size={88} />
        <Text style={styles.brand}>DeckBridge</Text>
        <Text style={styles.sub}>Starting DeckBridge...</Text>
        <ActivityIndicator size="small" color="#38BDF8" style={styles.spinner} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
  },
  hero: {
    alignItems: "center",
  },
  brand: {
    marginTop: 14,
    color: "#F8FAFC",
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  sub: {
    marginTop: 4,
    color: "#64748B",
    fontSize: 12,
    fontWeight: "600",
  },
  spinner: {
    marginTop: 16,
  },
});
