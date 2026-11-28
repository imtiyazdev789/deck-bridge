import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useKeepAwake } from "expo-keep-awake";
import * as ScreenOrientation from "expo-screen-orientation";
import { LightSensor } from "expo-sensors";
import { useRouter } from "expo-router";
import { Moon, Settings } from "lucide-react-native";
import {
  addVolumePageListener,
  setVolumeKeyPagingEnabled,
} from "../modules/deckbridge-native";
import {
  useConnectionStore,
  useDeckStore,
  useHealthStore,
} from "../store/useDeckStore";
import { TileRenderer } from "../components/widgets/TileRenderer";
import { ProcessKillerModal } from "../components/modals/ProcessKillerModal";
import { useAppTheme } from "../hooks/useAppTheme";

export default function DeckScreen() {
  useKeepAwake();
  const router = useRouter();
  const theme = useAppTheme();
  const layout = useDeckStore((s) => s.layout);
  const activePage = useDeckStore((s) => s.activePage);
  const setActivePage = useDeckStore((s) => s.setActivePage);
  const stepPage = useDeckStore((s) => s.stepPage);
  const prefs = useDeckStore((s) => s.prefs);
  const toast = useDeckStore((s) => s.toast);
  const showToast = useDeckStore((s) => s.showToast);

  const status = useConnectionStore((s) => s.status);
  const rttMs = useConnectionStore((s) => s.rttMs);
  const creds = useConnectionStore((s) => s.credentials);
  const [procModalOpen, setProcModalOpen] = useState(false);

  useEffect(() => {
    const orientation = layout?.orientation ?? "landscape";
    const lock =
      orientation === "portrait"
        ? ScreenOrientation.OrientationLock.PORTRAIT_UP
        : orientation === "landscape"
          ? ScreenOrientation.OrientationLock.LANDSCAPE
          : ScreenOrientation.OrientationLock.DEFAULT;
    void ScreenOrientation.lockAsync(lock).catch(() => {});
  }, [layout?.orientation]);

  useEffect(() => {
    if (status === "revoked") {
      router.replace("/pair");
    }
  }, [status, router]);

  useEffect(() => {
    void setVolumeKeyPagingEnabled(prefs.volumeKeyPaging);
    const sub = addVolumePageListener((evt) => {
      stepPage(evt.direction === "next" ? 1 : -1);
    });
    return () => {
      sub?.remove();
      void setVolumeKeyPagingEnabled(false);
    };
  }, [prefs.volumeKeyPaging, stepPage]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => showToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast, showToast]);

  useEffect(() => {
    if (!prefs.autoNightClock) return;
    let lowLuxSince: number | null = null;
    LightSensor.setUpdateInterval(1500);
    const sub = LightSensor.addListener(({ illuminance }) => {
      useHealthStore.getState().setAmbientLux(illuminance);
      if (illuminance < prefs.nightClockLuxThreshold) {
        if (lowLuxSince === null) lowLuxSince = Date.now();
        else if (Date.now() - lowLuxSince >= 6000) {
          router.push("/night-clock");
        }
      } else {
        lowLuxSince = null;
      }
    });
    return () => sub.remove();
  }, [prefs.autoNightClock, prefs.nightClockLuxThreshold, router]);

  const page = layout?.pages[activePage] ?? layout?.pages[0];
  const cols = layout?.columns ?? 4;
  const rows = layout?.rows ?? 2;

  const statusColor =
    status === "connected"
      ? "#22C55E"
      : status === "connecting" || status === "authenticating" || status === "disconnected"
        ? "#F59E0B"
        : "#EF4444";

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <View style={styles.topBar}>
        <View style={styles.statusCluster}>
          <View style={[styles.dot, { backgroundColor: statusColor }]} />
          <Text style={[styles.hostLabel, { color: theme.muted }]}>
            {creds?.hostName ?? "DeckBridge"} • {creds?.useUsbAdb ? "USB" : "Wi-Fi"}
            {rttMs !== null ? ` • ${rttMs}ms` : ""}
          </Text>
          {status !== "connected" && (
            <Text style={styles.reconnectingBadge}>Reconnecting (Cached)</Text>
          )}
        </View>

        <View style={styles.pagesCluster}>
          {layout?.pages.map((p, idx) => (
            <Pressable
              key={p.id}
              onPress={() => setActivePage(idx)}
              style={[
                styles.pagePill,
                { backgroundColor: idx === activePage ? "#0284C7" : theme.pillBg },
              ]}
            >
              <Text
                style={[
                  styles.pageText,
                  { color: idx === activePage ? "#FFFFFF" : theme.muted },
                ]}
              >
                {p.name}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.actionsCluster}>
          <Pressable
            onPress={() => router.push("/night-clock")}
            style={[styles.iconBtn, { backgroundColor: theme.pillBg }]}
          >
            <Moon size={16} color={theme.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => router.push("/settings")}
            style={[styles.iconBtn, { backgroundColor: theme.pillBg }]}
          >
            <Settings size={16} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>

      {toast && (
        <View style={[styles.toastBanner, { backgroundColor: theme.card }]}>
          <Text style={[styles.toastTitle, { color: theme.text }]}>{toast.title}</Text>
          <Text style={[styles.toastBody, { color: theme.textSecondary }]}>{toast.body}</Text>
        </View>
      )}

      <View style={styles.gridContainer}>
        {Array.from({ length: rows }).map((_, rIdx) => (
          <View key={`row-${rIdx}`} style={styles.gridRow}>
            {Array.from({ length: cols }).map((__, cIdx) => {
              const tile = page?.tiles.find(
                (t) =>
                  cIdx >= t.col &&
                  cIdx < t.col + t.col_span &&
                  rIdx >= t.row &&
                  rIdx < t.row + t.row_span,
              );
              if (!tile) {
                return (
                  <View
                    key={`empty-${rIdx}-${cIdx}`}
                    style={[
                      styles.emptySlot,
                      { backgroundColor: theme.emptyTile, borderColor: theme.subtleBorder },
                    ]}
                  />
                );
              }
              if (tile.col !== cIdx || tile.row !== rIdx) {
                return null;
              }
              return (
                <View key={tile.id} style={{ flex: tile.col_span }}>
                  <TileRenderer
                    tile={tile}
                    onOpenProcessKiller={() => setProcModalOpen(true)}
                  />
                </View>
              );
            })}
          </View>
        ))}
      </View>

      <ProcessKillerModal
        visible={procModalOpen}
        onClose={() => setProcModalOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 10, paddingVertical: 8 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  statusCluster: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 99 },
  hostLabel: { fontSize: 11, fontWeight: "600" },
  reconnectingBadge: {
    color: "#FBBF24",
    fontSize: 10,
    backgroundColor: "#271A03",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pagesCluster: { flexDirection: "row", gap: 6 },
  pagePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  pageText: { fontSize: 11, fontWeight: "600" },
  actionsCluster: { flexDirection: "row", gap: 8 },
  iconBtn: {
    padding: 6,
    borderRadius: 8,
  },
  toastBanner: {
    position: "absolute",
    top: 40,
    alignSelf: "center",
    zIndex: 30,
    borderWidth: 1,
    borderColor: "#38BDF8",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  toastTitle: { fontSize: 12, fontWeight: "700" },
  toastBody: { fontSize: 11 },
  gridContainer: { flex: 1, gap: 8 },
  gridRow: { flex: 1, flexDirection: "row", gap: 8 },
  emptySlot: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
  },
});
