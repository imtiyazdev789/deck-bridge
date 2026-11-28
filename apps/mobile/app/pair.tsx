import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import { Cable, QrCode, Wifi } from "lucide-react-native";
import {
  assertSafeLanTarget,
  type PairRequest,
  type PairResponse,
} from "@deckbridge/protocol";
import {
  addHostDiscoveredListener,
  startNsdDiscovery,
  stopNsdDiscovery,
  type DiscoveredHostEvent,
} from "../modules/deckbridge-native";
import { saveCredentials } from "../storage/auth";
import { deckClient } from "../services/deckClient";
import { useAppTheme } from "../hooks/useAppTheme";

function randomDeviceId(): string {
  return `android-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function PairScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [discovered, setDiscovered] = useState<DiscoveredHostEvent[]>([]);
  const [hostIp, setHostIp] = useState("");
  const [port, setPort] = useState("8765");
  const [pin, setPin] = useState("");
  const [deviceName, setDeviceName] = useState(
    `${Platform.OS === "android" ? "Android" : "Phone"} Deck`,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scanLock = useRef(false);

  useEffect(() => {
    const sub = addHostDiscoveredListener((host) => {
      setDiscovered((prev) => {
        if (prev.some((h) => h.hostIp === host.hostIp && h.port === host.port)) {
          return prev;
        }
        return [...prev, host];
      });
    });
    void startNsdDiscovery("_deckbridge._tcp.");
    return () => {
      sub?.remove();
      void stopNsdDiscovery();
    };
  }, []);

  const performPairing = async (
    targetHost: string,
    targetPort: number,
    targetPin: string,
    expectedFp?: string,
    useUsbAdb = false,
  ) => {
    setError(null);
    setBusy(true);
    try {
      assertSafeLanTarget(targetHost, false);
      const deviceId = randomDeviceId();
      const body: PairRequest = {
        pin: targetPin.trim(),
        device_id: deviceId,
        device_name: deviceName.trim() || "Android Deck",
        platform: Platform.OS,
        os_version: String(Platform.Version),
      };

      const resp = await fetch(`http://${targetHost}:${targetPort}/api/pair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => null)) as { message?: string } | null;
        throw new Error(errBody?.message ?? `Pairing failed (HTTP ${resp.status})`);
      }

      const data = (await resp.json()) as PairResponse;
      if (expectedFp && data.host_fp !== expectedFp) {
        throw new Error("Host fingerprint mismatch");
      }

      const creds = {
        host: targetHost,
        port: targetPort,
        hostName: data.host_name,
        hostFp: data.host_fp,
        deviceId,
        deviceName: body.device_name,
        token: data.token,
        useUsbAdb,
      };
      await saveCredentials(creds);
      deckClient.connectWithCredentials(creds);
      router.replace("/deck");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      scanLock.current = false;
    } finally {
      setBusy(false);
    }
  };

  const handleBarcode = (raw: string) => {
    if (scanLock.current || busy) return;
    if (!raw.startsWith("deckbridge://pair")) return;
    scanLock.current = true;
    try {
      const parsed = new URL(raw);
      const qrHost = parsed.searchParams.get("host");
      const qrPort = Number(parsed.searchParams.get("port") ?? "8765");
      const qrPin = parsed.searchParams.get("pin");
      const qrFp = parsed.searchParams.get("fp") ?? undefined;
      if (!qrHost || !qrPin) {
        throw new Error("QR code missing host or PIN");
      }
      void performPairing(qrHost, qrPort, qrPin, qrFp, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid QR payload");
      scanLock.current = false;
    }
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.bg }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.titleRow}>
        <QrCode size={22} color="#0284C7" />
        <Text style={[styles.title, { color: theme.text }]}>Pair with DeckBridge Desktop</Text>
      </View>

      {error && (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: theme.dangerBg, borderColor: theme.dangerBorder },
          ]}
        >
          <Text style={[styles.errorText, { color: theme.dangerText }]}>{error}</Text>
        </View>
      )}

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>1. Scan Pairing QR</Text>
        {!permission?.granted ? (
          <Pressable style={styles.primaryBtn} onPress={() => void requestPermission()}>
            <Text style={styles.btnText}>Grant Camera Permission</Text>
          </Pressable>
        ) : (
          <View style={styles.cameraBox}>
            <CameraView
              style={StyleSheet.absoluteFill}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={(res) => handleBarcode(res.data)}
            />
          </View>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
          2. Discovered on Wi-Fi (mDNS)
        </Text>
        {discovered.length === 0 ? (
          <Text style={[styles.muted, { color: theme.muted }]}>
            Scanning for _deckbridge._tcp.local. servers...
          </Text>
        ) : (
          discovered.map((item) => (
            <Pressable
              key={`${item.hostIp}:${item.port}`}
              style={[styles.hostRow, { backgroundColor: theme.pillBg }]}
              onPress={() => {
                setHostIp(item.hostIp);
                setPort(String(item.port));
              }}
            >
              <Wifi size={16} color="#22C55E" />
              <View style={{ flex: 1 }}>
                <Text style={[styles.hostName, { color: theme.text }]}>{item.hostName}</Text>
                <Text style={[styles.muted, { color: theme.muted }]}>
                  {item.hostIp}:{item.port}
                </Text>
              </View>
              <Text style={styles.selectText}>Select</Text>
            </Pressable>
          ))
        )}
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
          3. Manual / USB ADB Pairing
        </Text>
        <TextInput
          style={[
            styles.input,
            { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
          ]}
          placeholder="Device Name (e.g. Pixel 5 Desk)"
          placeholderTextColor={theme.muted}
          value={deviceName}
          onChangeText={setDeviceName}
        />
        <View style={styles.rowInputs}>
          <TextInput
            style={[
              styles.input,
              {
                flex: 2,
                backgroundColor: theme.inputBg,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
            placeholder="PC LAN IP or 127.0.0.1"
            placeholderTextColor={theme.muted}
            value={hostIp}
            onChangeText={setHostIp}
            autoCapitalize="none"
          />
          <TextInput
            style={[
              styles.input,
              {
                flex: 1,
                backgroundColor: theme.inputBg,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
            placeholder="Port"
            placeholderTextColor={theme.muted}
            value={port}
            onChangeText={setPort}
            keyboardType="number-pad"
          />
        </View>
        <TextInput
          style={[
            styles.input,
            { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
          ]}
          placeholder="6-Digit PIN"
          placeholderTextColor={theme.muted}
          value={pin}
          onChangeText={setPin}
          keyboardType="number-pad"
          maxLength={6}
        />

        <View style={styles.btnRow}>
          <Pressable
            disabled={busy || !hostIp || pin.length !== 6}
            style={[styles.primaryBtn, { flex: 1 }]}
            onPress={() => void performPairing(hostIp, Number(port) || 8765, pin, undefined, false)}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.btnText}>Pair Wi-Fi</Text>
            )}
          </Pressable>

          <Pressable
            disabled={busy || pin.length !== 6}
            style={[
              styles.adbBtn,
              { flex: 1, backgroundColor: theme.adbBg, borderColor: theme.adbBorder },
            ]}
            onPress={() =>
              void performPairing("127.0.0.1", Number(port) || 8765, pin, undefined, true)
            }
          >
            <Cable size={16} color={theme.adbText} />
            <Text style={[styles.adbText, { color: theme.adbText }]}>Pair USB ADB</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 18, gap: 14 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  title: { fontSize: 20, fontWeight: "700" },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  sectionTitle: { fontSize: 14, fontWeight: "600" },
  cameraBox: { height: 220, borderRadius: 12, overflow: "hidden", backgroundColor: "#171717" },
  hostRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 10,
  },
  hostName: { fontSize: 14, fontWeight: "600" },
  selectText: { color: "#0284C7", fontSize: 12, fontWeight: "600" },
  muted: { fontSize: 12 },
  rowInputs: { flexDirection: "row", gap: 8 },
  input: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  primaryBtn: {
    borderRadius: 10,
    backgroundColor: "#0284C7",
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  adbBtn: {
    flexDirection: "row",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  adbText: { fontWeight: "700", fontSize: 14 },
  errorBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  errorText: { fontSize: 13 },
});
