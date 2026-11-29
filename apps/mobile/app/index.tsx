import { useEffect } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { loadCredentials } from "../storage/auth";
import { deckClient } from "../services/deckClient";

export default function IndexScreen() {
  const router = useRouter();

  useEffect(() => {
    void (async () => {
      const creds = await loadCredentials();
      if (creds) {
        deckClient.connectWithCredentials(creds);
        router.replace("/deck");
      } else {
        router.replace("/pair");
      }
    })();
  }, [router]);

  return (
    <View style={styles.root}>
      <View style={styles.logoFrame}>
        <Image source={require("../assets/icon.png")} style={styles.logo} />
      </View>
      <Text style={styles.brand}>DeckBridge</Text>
      <ActivityIndicator size="small" color="#38BDF8" style={styles.spinner} />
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
  logoFrame: {
    width: 84,
    height: 84,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.35)",
    backgroundColor: "#0C101B",
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: 84,
    height: 84,
  },
  brand: {
    marginTop: 14,
    color: "#F8FAFC",
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  spinner: {
    marginTop: 18,
  },
});
