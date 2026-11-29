import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AlertCircle,
  Cable,
  CheckCircle2,
  QrCode,
  Radio,
  SlidersHorizontal,
  Wifi,
} from "lucide-react-native";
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
import { BridgeMascot } from "../components/BridgeMascot";
import { mobileAlerts } from "../store/useDeckStore";

type PairTab = "qr" | "wifi" | "manual";

function randomDeviceId(): string {
  return `android-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function PairScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const theme = useAppTheme();

  const [tab, setTab] = useState<PairTab>("qr");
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

  const isWide = width >= 680;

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
      mobileAlerts.success("Paired Successfully", `Connected to ${data.host_name}`);
      router.replace("/deck");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      mobileAlerts.error("Pairing Failed", msg);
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

  const renderQrCard = () => (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.badgeIcon, { backgroundColor: theme.accentSoft }]}>
          <QrCode size={16} color={theme.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Scan Pairing QR</Text>
          <Text style={[styles.muted, { color: theme.muted }]}>
            Open DeckBridge Desktop → Pair New Phone
          </Text>
        </View>
      </View>

      {!permission?.granted ? (
        <View style={[styles.permBox, { backgroundColor: theme.surface, borderColor: theme.subtleBorder }]}>
          <QrCode size={32} color={theme.accent} />
          <Text style={[styles.permText, { color: theme.textSecondary }]}>
            Camera access is required to scan the pairing QR code on your PC monitor.
          </Text>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: theme.accentStrong }]}
            onPress={() => void requestPermission()}
          >
            <Text style={styles.btnText}>Enable Camera Scanner</Text>
          </Pressable>
        </View>
      ) : (
        <View style={[styles.cameraBox, isWide && { height: 250 }]}>
          <CameraView
            style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={(res) => handleBarcode(res.data)}
          />
          <View style={styles.reticleOverlay} pointerEvents="none">
            <View style={[styles.reticleFrame, { borderColor: `${theme.accent}88` }]} />
            <View style={styles.scanTipPill}>
              <Text style={styles.scanTipText}>
                {busy ? "Pairing..." : "Align desktop QR inside frame"}
              </Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );

  const renderWifiCard = () => (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.badgeIcon, { backgroundColor: theme.successBg }]}>
          <Radio size={16} color={theme.success} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Nearby PCs (mDNS)</Text>
          <Text style={[styles.muted, { color: theme.muted }]}>
            Listening for _deckbridge._tcp.local. hosts
          </Text>
        </View>
      </View>

      {discovered.length === 0 ? (
        <View style={[styles.emptyWifiBox, { backgroundColor: theme.surface, borderColor: theme.subtleBorder }]}>
          <BridgeMascot mood="scanning" size={56} showBubble />
          <Text style={[styles.muted, { color: theme.muted, textAlign: "center" }]}>
            Scanning Wi-Fi for DeckBridge hosts. Keep PC & phone on the same network, or use Manual / USB ADB.
          </Text>
        </View>
      ) : (
        <View style={styles.hostList}>
          {discovered.map((item) => {
            const selected = hostIp === item.hostIp && port === String(item.port);
            return (
              <Pressable
                key={`${item.hostIp}:${item.port}`}
                style={[
                  styles.hostRow,
                  {
                    backgroundColor: selected ? theme.accentSoft : theme.surface,
                    borderColor: selected ? theme.accent : theme.subtleBorder,
                  },
                ]}
                onPress={() => {
                  setHostIp(item.hostIp);
                  setPort(String(item.port));
                  if (!isWide) setTab("manual");
                }}
              >
                <Wifi size={17} color={theme.success} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.hostName, { color: theme.text }]}>{item.hostName}</Text>
                  <Text style={[styles.muted, { color: theme.muted }]}>
                    {item.hostIp}:{item.port} {item.fp ? `· ${item.fp.slice(0, 8)}` : ""}
                  </Text>
                </View>
                {selected ? (
                  <CheckCircle2 size={18} color={theme.accent} />
                ) : (
                  <Text style={[styles.selectText, { color: theme.accent }]}>Use Host</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );

  const renderManualCard = () => (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.badgeIcon, { backgroundColor: theme.accentSoft }]}>
          <SlidersHorizontal size={16} color={theme.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Manual Wi-Fi or USB / ADB Tunnel
          </Text>
          <Text style={[styles.muted, { color: theme.muted }]}>
            For USB ADB tunnel, run adb reverse tcp:8765 tcp:8765 first
          </Text>
        </View>
      </View>

      <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Device Name</Text>
      <TextInput
        style={[
          styles.input,
          { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
        ]}
        placeholder="e.g. OnePlus Desk Deck"
        placeholderTextColor={theme.muted}
        value={deviceName}
        onChangeText={setDeviceName}
      />

      <View style={styles.rowInputs}>
        <View style={{ flex: 2, gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>PC LAN IP</Text>
          <TextInput
            style={[
              styles.input,
              { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
            ]}
            placeholder="192.168.0.x"
            placeholderTextColor={theme.muted}
            value={hostIp}
            onChangeText={setHostIp}
            autoCapitalize="none"
          />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Port</Text>
          <TextInput
            style={[
              styles.input,
              { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
            ]}
            placeholder="8765"
            placeholderTextColor={theme.muted}
            value={port}
            onChangeText={setPort}
            keyboardType="number-pad"
          />
        </View>
      </View>

      <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>6-Digit Pairing PIN</Text>
      <TextInput
        style={[
          styles.pinInput,
          { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
        ]}
        placeholder="• • • • • •"
        placeholderTextColor={theme.muted}
        value={pin}
        onChangeText={setPin}
        keyboardType="number-pad"
        maxLength={6}
      />

      <View style={styles.btnRow}>
        <Pressable
          disabled={busy || !hostIp || pin.length !== 6}
          style={[
            styles.primaryBtn,
            {
              flex: 1,
              backgroundColor: theme.accentStrong,
              opacity: busy || !hostIp || pin.length !== 6 ? 0.45 : 1,
            },
          ]}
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
            {
              flex: 1,
              backgroundColor: theme.adbBg,
              borderColor: theme.adbBorder,
              opacity: busy || pin.length !== 6 ? 0.45 : 1,
            },
          ]}
          onPress={() =>
            void performPairing("127.0.0.1", Number(port) || 8765, pin, undefined, true)
          }
        >
          <Cable size={16} color={theme.adbText} />
          <Text style={[styles.adbText, { color: theme.adbText }]}>Pair USB / ADB</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.bg }]}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(18, insets.top + 8),
          paddingBottom: Math.max(24, insets.bottom + 12),
          paddingLeft: Math.max(18, insets.left),
          paddingRight: Math.max(18, insets.right),
        },
      ]}
    >
      <View style={styles.heroRow}>
        <View style={styles.brandCluster}>
          <View style={[styles.logoFrame, { borderColor: `${theme.accent}44` }]}>
            <Image source={require("../assets/icon.png")} style={styles.logo} />
          </View>
          <View>
            <Text style={[styles.title, { color: theme.text }]}>Pair DeckBridge</Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>
              Connect this device to DeckBridge Desktop v2.0
            </Text>
          </View>
        </View>
        <BridgeMascot mood={busy ? "happy" : "scanning"} size={44} showBubble />
      </View>

      {error && (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: theme.dangerBg, borderColor: theme.dangerBorder },
          ]}
        >
          <AlertCircle size={17} color={theme.dangerText} />
          <Text style={[styles.errorText, { color: theme.dangerText }]}>{error}</Text>
        </View>
      )}

      {!isWide && (
        <View style={[styles.tabBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {[
            { id: "qr" as const, label: "QR Scan" },
            { id: "wifi" as const, label: `Wi-Fi (${discovered.length})` },
            { id: "manual" as const, label: "Manual / USB" },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={[
                  styles.tabChip,
                  { backgroundColor: active ? theme.accentStrong : "transparent" },
                ]}
              >
                <Text style={[styles.tabText, { color: active ? "#FFFFFF" : theme.muted }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {isWide ? (
        <View style={styles.wideColumns}>
          <View style={styles.wideCol}>
            {renderQrCard()}
            {renderWifiCard()}
          </View>
          <View style={styles.wideCol}>{renderManualCard()}</View>
        </View>
      ) : (
        <>
          {tab === "qr" && renderQrCard()}
          {tab === "wifi" && renderWifiCard()}
          {tab === "manual" && renderManualCard()}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 14 },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  logoFrame: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    backgroundColor: "#0C101B",
  },
  logo: {
    width: 44,
    height: 44,
  },
  title: { fontSize: 20, fontWeight: "800" },
  subtitle: { fontSize: 12, marginTop: 1 },
  tabBar: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  tabChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: "center",
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  wideColumns: {
    flexDirection: "row",
    gap: 14,
    alignItems: "flex-start",
  },
  wideCol: {
    flex: 1,
    gap: 14,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  badgeIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: { fontSize: 14.5, fontWeight: "700" },
  permBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 12,
  },
  permText: {
    fontSize: 12.5,
    textAlign: "center",
  },
  cameraBox: {
    height: 235,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#090D15",
  },
  reticleOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
  },
  reticleFrame: {
    width: 154,
    height: 154,
    borderRadius: 20,
    borderWidth: 2,
    borderStyle: "dashed",
  },
  scanTipPill: {
    backgroundColor: "rgba(0,0,0,0.68)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  scanTipText: {
    color: "#E2E8F0",
    fontSize: 11,
    fontWeight: "600",
  },
  emptyWifiBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    alignItems: "center",
    gap: 8,
  },
  hostList: {
    gap: 8,
  },
  hostRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  hostName: { fontSize: 14, fontWeight: "700" },
  selectText: { fontSize: 12, fontWeight: "700" },
  muted: { fontSize: 11.5 },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  rowInputs: { flexDirection: "row", gap: 8 },
  input: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  pinInput: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 19,
    fontWeight: "800",
    fontFamily: "monospace",
    letterSpacing: 6,
    textAlign: "center",
  },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  adbBtn: {
    flexDirection: "row",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  adbText: { fontWeight: "700", fontSize: 14 },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  errorText: { fontSize: 12.5, flex: 1 },
});
