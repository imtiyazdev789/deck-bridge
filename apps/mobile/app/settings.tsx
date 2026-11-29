import { useState, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowLeft,
  Battery,
  BatteryCharging,
  Cable,
  Eye,
  Flame,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
  Vibrate,
  Volume2,
  Wifi,
} from "lucide-react-native";
import { clearCredentials, saveCredentials } from "../storage/auth";
import { clearCachedLayout, type MobileThemePreference } from "../storage/mmkv";
import {
  mobileAlerts,
  useConnectionStore,
  useDeckStore,
  useHealthStore,
} from "../store/useDeckStore";
import { deckClient } from "../services/deckClient";
import { useAppTheme, type AppThemeColors } from "../hooks/useAppTheme";

const THEME_OPTIONS: { id: MobileThemePreference; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "OLED Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
  { id: "system", label: "System", icon: Smartphone },
];

const LUX_PRESETS = [5, 12, 25];
const DIM_PRESETS = [
  { label: "2%", value: 0.02 },
  { label: "4%", value: 0.04 },
  { label: "8%", value: 0.08 },
  { label: "15%", value: 0.15 },
];

function SettingToggleRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
  theme,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
  theme: AppThemeColors;
}) {
  return (
    <View style={[styles.switchRow, { borderBottomColor: theme.subtleBorder }]}>
      <View style={styles.rowLeft}>
        <View style={[styles.rowIconBox, { backgroundColor: theme.pillBg }]}>{icon}</View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
          <Text style={[styles.rowSub, { color: theme.muted }]}>{subtitle}</Text>
        </View>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.pillBg, true: theme.accentStrong }}
        thumbColor={value ? "#FFFFFF" : theme.muted}
      />
    </View>
  );
}

export default function MobileSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const theme = useAppTheme();

  const creds = useConnectionStore((s) => s.credentials);
  const status = useConnectionStore((s) => s.status);
  const rttMs = useConnectionStore((s) => s.rttMs);
  const prefs = useDeckStore((s) => s.prefs);
  const updatePrefs = useDeckStore((s) => s.updatePrefs);
  const health = useHealthStore();
  const [confirmUnpair, setConfirmUnpair] = useState(false);

  const isWide = width >= 680;
  const isLive = status === "connected";
  const statusColor = isLive
    ? theme.success
    : status === "revoked"
      ? theme.danger
      : theme.warning;

  const toggleUsbMode = async (useUsb: boolean) => {
    if (!creds) return;
    const next = { ...creds, useUsbAdb: useUsb };
    await saveCredentials(next);
    deckClient.disconnect();
    deckClient.connectWithCredentials(next);
    mobileAlerts.info(
      useUsb ? "Switched to USB Mode" : "Switched to Wi-Fi Mode",
      useUsb ? "Connecting via USB cable" : `Connecting to ${creds.host}`,
    );
  };

  const handleUnpair = async () => {
    if (!confirmUnpair) {
      setConfirmUnpair(true);
      return;
    }
    deckClient.disconnect();
    await clearCredentials();
    clearCachedLayout();
    useConnectionStore.getState().setCredentials(null);
    mobileAlerts.warning("Device Unpaired", "Removed saved computer credentials");
    router.replace("/pair");
  };

  const appearanceCard = (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[styles.sectionTitle, { color: theme.accent }]}>Appearance</Text>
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
                  backgroundColor: active ? theme.accentStrong : theme.surface,
                  borderColor: active ? theme.accent : theme.border,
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
      <Text style={[styles.muted, { color: theme.muted }]}>
        Night-Clock always enforces pure #000000 OLED black for zero dark-room glare.
      </Text>
    </View>
  );

  const hostCard = (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.cardTitleRow}>
        <Text style={[styles.sectionTitle, { color: theme.accent }]}>Paired Host</Text>
        <View style={[styles.statusBadge, { backgroundColor: `${statusColor}20` }]}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: statusColor }]}>
            {status.toUpperCase()} {rttMs !== null ? `· ${rttMs}ms` : ""}
          </Text>
        </View>
      </View>

      <View style={[styles.hostMetaBox, { backgroundColor: theme.surface, borderColor: theme.subtleBorder }]}>
        <View style={styles.hostRowTop}>
          {creds?.useUsbAdb ? (
            <Cable size={16} color={theme.accent} />
          ) : (
            <Wifi size={16} color={theme.accent} />
          )}
          <Text style={[styles.hostNameText, { color: theme.text }]}>
            {creds?.hostName ?? "Not Paired"}
          </Text>
        </View>
        <Text style={[styles.muted, { color: theme.muted }]}>
          {creds
            ? `${creds.useUsbAdb ? "127.0.0.1 (USB ADB)" : `${creds.host}:${creds.port}`} · FP ${creds.hostFp.slice(0, 12)}`
            : "Pair with DeckBridge Desktop to connect"}
        </Text>
      </View>

      <SettingToggleRow
        icon={<Cable size={15} color={theme.accent} />}
        title="USB ADB Tunnel Mode"
        subtitle="Route WebSocket via 127.0.0.1:8765 over ADB"
        value={Boolean(creds?.useUsbAdb)}
        onValueChange={(v) => void toggleUsbMode(v)}
        theme={theme}
      />

      <View style={styles.hostActions}>
        {creds && (
          <Pressable
            style={[
              styles.reconnectBtn,
              { backgroundColor: theme.accentSoft, borderColor: `${theme.accent}55` },
            ]}
            onPress={() => {
              deckClient.disconnect();
              deckClient.connectWithCredentials(creds);
            }}
          >
            <RefreshCw size={14} color={theme.accent} />
            <Text style={[styles.reconnectText, { color: theme.accent }]}>Reconnect</Text>
          </Pressable>
        )}

        <Pressable
          style={[
            styles.unpairBtn,
            {
              backgroundColor: confirmUnpair ? theme.danger : theme.dangerBg,
              borderColor: theme.dangerBorder,
            },
          ]}
          onPress={() => void handleUnpair()}
        >
          <Trash2 size={14} color={confirmUnpair ? "#FFFFFF" : theme.dangerText} />
          <Text
            style={[
              styles.unpairText,
              { color: confirmUnpair ? "#FFFFFF" : theme.dangerText },
            ]}
          >
            {confirmUnpair ? "Confirm Unpair" : "Unpair Device"}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  const controlsCard = (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[styles.sectionTitle, { color: theme.accent }]}>
        OLED Guardrails & Controls
      </Text>

      <SettingToggleRow
        icon={<Moon size={15} color={theme.accent} />}
        title="Auto Night-Clock"
        subtitle="Dim to OLED clock when room light drops"
        value={prefs.autoNightClock}
        onValueChange={(v) => updatePrefs({ autoNightClock: v })}
        theme={theme}
      />

      <View style={styles.presetSection}>
        <Text style={[styles.presetLabel, { color: theme.textSecondary }]}>
          Night-Clock Lux Threshold
        </Text>
        <View style={styles.presetRow}>
          {LUX_PRESETS.map((lux) => {
            const active = prefs.nightClockLuxThreshold === lux;
            return (
              <Pressable
                key={lux}
                onPress={() => updatePrefs({ nightClockLuxThreshold: lux })}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? theme.accentStrong : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={[styles.presetText, { color: active ? "#FFFFFF" : theme.textSecondary }]}>
                  {lux} lux
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.presetSection}>
        <Text style={[styles.presetLabel, { color: theme.textSecondary }]}>
          Dim Brightness Floor
        </Text>
        <View style={styles.presetRow}>
          {DIM_PRESETS.map((item) => {
            const active = Math.abs(prefs.dimBrightnessFloor - item.value) < 0.005;
            return (
              <Pressable
                key={item.label}
                onPress={() => updatePrefs({ dimBrightnessFloor: item.value })}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? theme.accentStrong : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={[styles.presetText, { color: active ? "#FFFFFF" : theme.textSecondary }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <SettingToggleRow
        icon={<Flame size={15} color={theme.warning} />}
        title="Thermal Throttle (>=38°C)"
        subtitle="Lower screen brightness if battery warms up"
        value={prefs.thermalThrottleEnabled}
        onValueChange={(v) => updatePrefs({ thermalThrottleEnabled: v })}
        theme={theme}
      />

      <SettingToggleRow
        icon={<Eye size={15} color={theme.success} />}
        title="Keep Screen Awake"
        subtitle="Prevent screen timeout while Deck is open"
        value={prefs.keepAwake}
        onValueChange={(v) => updatePrefs({ keepAwake: v })}
        theme={theme}
      />

      <SettingToggleRow
        icon={<Volume2 size={15} color={theme.accent} />}
        title="Volume Key Page Switching"
        subtitle="Use hardware volume buttons to change pages"
        value={prefs.volumeKeyPaging}
        onValueChange={(v) => updatePrefs({ volumeKeyPaging: v })}
        theme={theme}
      />

      <SettingToggleRow
        icon={<Vibrate size={15} color={theme.accent} />}
        title="Haptic Feedback"
        subtitle="Tactile vibration on tile press and results"
        value={prefs.hapticsEnabled}
        onValueChange={(v) => updatePrefs({ hapticsEnabled: v })}
        theme={theme}
      />

      <SettingToggleRow
        icon={<ShieldAlert size={15} color={theme.danger} />}
        title="Confirm Process Kill"
        subtitle="Require a 2-step tap before terminating apps"
        value={prefs.confirmProcessKill}
        onValueChange={(v) => updatePrefs({ confirmProcessKill: v })}
        theme={theme}
      />
    </View>
  );

  const sensorsCard = (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[styles.sectionTitle, { color: theme.accent }]}>Live Device Sensors</Text>
      <View style={styles.sensorGrid}>
        <View style={[styles.sensorBox, { backgroundColor: theme.surface, borderColor: theme.subtleBorder }]}>
          <View style={styles.sensorHeader}>
            {health.isCharging ? (
              <BatteryCharging size={14} color={theme.success} />
            ) : (
              <Battery size={14} color={theme.accent} />
            )}
            <Text style={[styles.sensorLabel, { color: theme.muted }]}>Battery</Text>
          </View>
          <Text style={[styles.sensorVal, { color: theme.text }]}>{health.batteryPct}%</Text>
          <Text style={[styles.sensorSub, { color: theme.muted }]}>
            {health.isCharging ? "Charging" : "Discharging"}
          </Text>
        </View>

        <View style={[styles.sensorBox, { backgroundColor: theme.surface, borderColor: theme.subtleBorder }]}>
          <View style={styles.sensorHeader}>
            <Flame
              size={14}
              color={
                health.tempCelsius !== null && health.tempCelsius >= 38
                  ? theme.warning
                  : theme.accent
              }
            />
            <Text style={[styles.sensorLabel, { color: theme.muted }]}>Battery Temp</Text>
          </View>
          <Text style={[styles.sensorVal, { color: theme.text }]}>
            {health.tempCelsius !== null ? `${health.tempCelsius.toFixed(1)}°C` : "N/A"}
          </Text>
          <Text style={[styles.sensorSub, { color: theme.muted }]}>Cap 38.0°C</Text>
        </View>

        <View style={[styles.sensorBox, { backgroundColor: theme.surface, borderColor: theme.subtleBorder }]}>
          <View style={styles.sensorHeader}>
            <Sliders size={14} color={theme.accent} />
            <Text style={[styles.sensorLabel, { color: theme.muted }]}>Thermal API</Text>
          </View>
          <Text style={[styles.sensorValSmall, { color: theme.text }]}>
            {(health.thermalStatus ?? "N/A").toUpperCase()}
          </Text>
          <Text style={[styles.sensorSub, { color: theme.muted }]}>Android Power</Text>
        </View>

        <View style={[styles.sensorBox, { backgroundColor: theme.surface, borderColor: theme.subtleBorder }]}>
          <View style={styles.sensorHeader}>
            <Sun size={14} color={theme.warning} />
            <Text style={[styles.sensorLabel, { color: theme.muted }]}>Ambient Light</Text>
          </View>
          <Text style={[styles.sensorVal, { color: theme.text }]}>
            {health.ambientLux !== null ? `${health.ambientLux.toFixed(0)} lux` : "N/A"}
          </Text>
          <Text style={[styles.sensorSub, { color: theme.muted }]}>
            Trigger &lt;{prefs.nightClockLuxThreshold} lux
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.bg }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(14, insets.top + 6),
          paddingBottom: Math.max(24, insets.bottom + 12),
          paddingLeft: Math.max(16, insets.left),
          paddingRight: Math.max(16, insets.right),
        },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: theme.pillBg, borderColor: theme.border }]}
        >
          <ArrowLeft size={17} color={theme.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>Mobile Settings & Health</Text>
          <Text style={[styles.muted, { color: theme.muted }]}>
            DeckBridge v2.0 Android Companion (`com.deckbridge.app`)
          </Text>
        </View>
      </View>

      {isWide ? (
        <View style={styles.wideColumns}>
          <View style={styles.wideCol}>
            {appearanceCard}
            {hostCard}
            {sensorsCard}
          </View>
          <View style={styles.wideCol}>{controlsCard}</View>
        </View>
      ) : (
        <>
          {appearanceCard}
          {hostCard}
          {controlsCard}
          {sensorsCard}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  title: { fontSize: 18, fontWeight: "800" },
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
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "800",
  },
  themeRow: { flexDirection: "row", gap: 8 },
  themeChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 10,
  },
  themeLabel: { fontSize: 12, fontWeight: "700" },
  hostMetaBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  hostRowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  hostNameText: {
    fontSize: 15,
    fontWeight: "700",
  },
  hostActions: {
    flexDirection: "row",
    gap: 10,
  },
  reconnectBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 11,
  },
  reconnectText: {
    fontSize: 13,
    fontWeight: "700",
  },
  unpairBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 11,
  },
  unpairText: { fontWeight: "700", fontSize: 13 },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    gap: 10,
    borderBottomWidth: 1,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  rowIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  rowTitle: { fontSize: 13.5, fontWeight: "600" },
  rowSub: { fontSize: 11, marginTop: 1 },
  muted: { fontSize: 11.5 },
  presetSection: {
    gap: 6,
  },
  presetLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  presetRow: {
    flexDirection: "row",
    gap: 8,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
  },
  presetText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  sensorGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  sensorBox: {
    width: "48%",
    flexGrow: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  sensorHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  sensorLabel: {
    fontSize: 11,
    fontWeight: "600",
  },
  sensorVal: {
    fontSize: 18,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  sensorValSmall: {
    fontSize: 14,
    fontWeight: "800",
  },
  sensorSub: {
    fontSize: 10.5,
  },
});
