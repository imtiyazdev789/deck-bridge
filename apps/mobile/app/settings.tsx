import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, Moon, Smartphone, Sun, Trash2 } from "lucide-react-native";
import { clearCredentials, saveCredentials } from "../storage/auth";
import { clearCachedLayout, type MobileThemePreference } from "../storage/mmkv";
import {
  useConnectionStore,
  useDeckStore,
  useHealthStore,
} from "../store/useDeckStore";
import { deckClient } from "../services/deckClient";
import { useAppTheme } from "../hooks/useAppTheme";

const THEME_OPTIONS: { id: MobileThemePreference; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "OLED Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
  { id: "system", label: "System", icon: Smartphone },
];

export default function MobileSettingsScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const creds = useConnectionStore((s) => s.credentials);
  const status = useConnectionStore((s) => s.status);
  const rttMs = useConnectionStore((s) => s.rttMs);
  const prefs = useDeckStore((s) => s.prefs);
  const updatePrefs = useDeckStore((s) => s.updatePrefs);
  const health = useHealthStore();

  const toggleUsbMode = async (useUsb: boolean) => {
    if (!creds) return;
    const next = { ...creds, useUsbAdb: useUsb };
    await saveCredentials(next);
    deckClient.disconnect();
    deckClient.connectWithCredentials(next);
  };

  const handleUnpair = async () => {
    deckClient.disconnect();
    await clearCredentials();
    clearCachedLayout();
    useConnectionStore.getState().setCredentials(null);
    router.replace("/pair");
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.bg }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: theme.pillBg }]}
        >
          <ArrowLeft size={18} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Mobile Settings & Health</Text>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={styles.sectionTitle}>Appearance</Text>
        <View style={styles.themeRow}>
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = prefs.themeMode === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => updatePrefs({ themeMode: opt.id })}
                style={[
                  styles.themeChip,
                  {
                    backgroundColor: active ? "#0284C7" : theme.pillBg,
                    borderColor: active ? "#38BDF8" : theme.border,
                  },
                ]}
              >
                <Icon size={14} color={active ? "#FFFFFF" : theme.textSecondary} />
                <Text
                  style={[
                    styles.themeLabel,
                    { color: active ? "#FFFFFF" : theme.textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={styles.sectionTitle}>Paired Host</Text>
        <Text style={[styles.rowText, { color: theme.textSecondary }]}>
          Host: {creds?.hostName ?? "None"}
        </Text>
        <Text style={[styles.muted, { color: theme.muted }]}>
          Address: {creds?.useUsbAdb ? "127.0.0.1 (USB ADB)" : `${creds?.host}:${creds?.port}`} •{" "}
          Status: {status} {rttMs !== null ? `(${rttMs}ms)` : ""}
        </Text>

        <View style={styles.switchRow}>
          <Text style={[styles.rowText, { color: theme.textSecondary }]}>
            Use USB ADB Mode (127.0.0.1)
          </Text>
          <Switch
            value={Boolean(creds?.useUsbAdb)}
            onValueChange={(v) => void toggleUsbMode(v)}
          />
        </View>

        <Pressable
          style={[
            styles.unpairBtn,
            { backgroundColor: theme.dangerBg, borderColor: theme.dangerBorder },
          ]}
          onPress={() => void handleUnpair()}
        >
          <Trash2 size={15} color={theme.dangerText} />
          <Text style={[styles.unpairText, { color: theme.dangerText }]}>
            Unpair & Clear Keystore
          </Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={styles.sectionTitle}>OLED, Controls & Thermal Guardrails</Text>

        <View style={styles.switchRow}>
          <Text style={[styles.rowText, { color: theme.textSecondary }]}>
            Auto Night-Clock in Dark Room
          </Text>
          <Switch
            value={prefs.autoNightClock}
            onValueChange={(v) => updatePrefs({ autoNightClock: v })}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.rowText, { color: theme.textSecondary }]}>
            Thermal Brightness Throttle (&ge;38°C)
          </Text>
          <Switch
            value={prefs.thermalThrottleEnabled}
            onValueChange={(v) => updatePrefs({ thermalThrottleEnabled: v })}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.rowText, { color: theme.textSecondary }]}>
            Physical Volume Buttons Switch Pages
          </Text>
          <Switch
            value={prefs.volumeKeyPaging}
            onValueChange={(v) => updatePrefs({ volumeKeyPaging: v })}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.rowText, { color: theme.textSecondary }]}>Haptic Feedback</Text>
          <Switch
            value={prefs.hapticsEnabled}
            onValueChange={(v) => updatePrefs({ hapticsEnabled: v })}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.rowText, { color: theme.textSecondary }]}>
            Confirm Before Killing Process
          </Text>
          <Switch
            value={prefs.confirmProcessKill}
            onValueChange={(v) => updatePrefs({ confirmProcessKill: v })}
          />
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={styles.sectionTitle}>Live Device Sensors</Text>
        <Text style={[styles.rowText, { color: theme.textSecondary }]}>
          Battery: {health.batteryPct}% ({health.isCharging ? "Charging" : "Discharging"})
        </Text>
        <Text style={[styles.rowText, { color: theme.textSecondary }]}>
          Battery Temp: {health.tempCelsius !== null ? `${health.tempCelsius.toFixed(1)}°C` : "N/A"}
        </Text>
        <Text style={[styles.rowText, { color: theme.textSecondary }]}>
          Thermal Status: {health.thermalStatus ?? "N/A"}
        </Text>
        <Text style={[styles.rowText, { color: theme.textSecondary }]}>
          Ambient Light: {health.ambientLux !== null ? `${health.ambientLux.toFixed(1)} lux` : "N/A"}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { padding: 8, borderRadius: 10 },
  title: { fontSize: 18, fontWeight: "700" },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  sectionTitle: { color: "#0284C7", fontSize: 13, fontWeight: "700" },
  themeRow: { flexDirection: "row", gap: 8 },
  themeChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 9,
  },
  themeLabel: { fontSize: 12, fontWeight: "600" },
  rowText: { fontSize: 13 },
  muted: { fontSize: 12 },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 4,
  },
  unpairBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
  },
  unpairText: { fontWeight: "700", fontSize: 13 },
});
