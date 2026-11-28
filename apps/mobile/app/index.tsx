import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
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
    <View style={{ flex: 1, backgroundColor: "#000000", justifyContent: "center", alignItems: "center" }}>
      <ActivityIndicator size="large" color="#38BDF8" />
    </View>
  );
}
