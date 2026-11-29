import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as ScreenOrientation from "expo-screen-orientation";
import { LightSensor } from "expo-sensors";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Battery,
  BatteryCharging,
  Cable,
  Moon,
  RefreshCw,
  Settings,
  Wifi,
  X,
} from "lucide-react-native";
import {
  addVolumePageListener,
  setVolumeKeyPagingEnabled,
} from "../modules/deckbridge-native";
import {
  useConnectionStore,
  useDeckStore,
  useHealthStore,
  useTelemetryStore,
} from "../store/useDeckStore";
import { deckClient } from "../services/deckClient";
import { TileRenderer } from "../components/widgets/TileRenderer";
import { ProcessKillerModal } from "../components/modals/ProcessKillerModal";
import { BridgeMascot, type MascotMood } from "../components/BridgeMascot";
import { DeskClockModal, MainClockPill } from "../components/ClockWidget";
import { useAppTheme } from "../hooks/useAppTheme";

const GRID_GAP = 10;
const KEEP_AWAKE_TAG = "deck-screen";

export default function DeckScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const theme = useAppTheme();

  const layout = useDeckStore((s) => s.layout);
  const tileStates = useDeckStore((s) => s.tileStates);
  const activePage = useDeckStore((s) => s.activePage);
  const setActivePage = useDeckStore((s) => s.setActivePage);
  const stepPage = useDeckStore((s) => s.stepPage);
  const prefs = useDeckStore((s) => s.prefs);
  const toast = useDeckStore((s) => s.toast);
  const showToast = useDeckStore((s) => s.showToast);

  const status = useConnectionStore((s) => s.status);
  const rttMs = useConnectionStore((s) => s.rttMs);
  const creds = useConnectionStore((s) => s.credentials);
  const batteryPct = useHealthStore((s) => s.batteryPct);
  const isCharging = useHealthStore((s) => s.isCharging);
  const cpuLoad = useTelemetryStore((s) => s.cpuLoadPct);
  const gpuLoad = useTelemetryStore((s) => s.gpuLoadPct);

  const [procModalOpen, setProcModalOpen] = useState(false);
  const [clockModalOpen, setClockModalOpen] = useState(false);
  const [gridSize, setGridSize] = useState({ width: 0, height: 0 });
  const pagerRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const livePulse = useRef(new Animated.Value(0)).current;
  const toastSlideY = useRef(new Animated.Value(-24)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (prefs.keepAwake) {
      void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    } else {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    }
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [prefs.keepAwake]);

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
    const loop = Animated.loop(
      Animated.timing(livePulse, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [livePulse]);

  useEffect(() => {
    if (!toast) return;
    toastSlideY.setValue(-20);
    toastOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(toastSlideY, {
        toValue: 0,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }),
      Animated.timing(toastOpacity, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start();
    const t = setTimeout(() => showToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast, showToast, toastSlideY, toastOpacity]);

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

  useEffect(() => {
    if (gridSize.width <= 0 || !pagerRef.current) return;
    pagerRef.current.scrollTo({
      x: activePage * gridSize.width,
      animated: true,
    });
  }, [activePage, gridSize.width]);

  const handleGridLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setGridSize((prev) =>
      Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1
        ? prev
        : { width: w, height: h },
    );
  }, []);

  const handlePagerMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (gridSize.width <= 0) return;
      const nextIdx = Math.round(e.nativeEvent.contentOffset.x / gridSize.width);
      const maxIdx = Math.max(0, (layout?.pages.length ?? 1) - 1);
      const clamped = Math.max(0, Math.min(maxIdx, nextIdx));
      if (clamped !== activePage) {
        setActivePage(clamped);
      }
    },
    [gridSize.width, layout?.pages.length, activePage, setActivePage],
  );

  const cols = layout?.columns ?? 4;
  const rows = layout?.rows ?? 2;
  const pages = layout?.pages ?? [];

  const cellWidth =
    gridSize.width > 0 ? Math.max(0, (gridSize.width - GRID_GAP * (cols - 1)) / cols) : 0;
  const cellHeight =
    gridSize.height > 0 ? Math.max(0, (gridSize.height - GRID_GAP * (rows - 1)) / rows) : 0;

  const isLive = status === "connected";
  const statusColor = isLive
    ? theme.success
    : status === "connecting" || status === "authenticating" || status === "disconnected"
      ? theme.warning
      : theme.danger;

  const statusLabel = isLive
    ? "LIVE"
    : status === "connecting" || status === "authenticating"
      ? "SYNC"
      : "CACHED";

  const isMicMuted = pages.some((p) =>
    p.tiles.some((t) => t.action_id === "system.mic_mute" && tileStates[t.id]?.active === true),
  );

  const mascotMood: MascotMood =
    !isLive
      ? "sleeping"
      : isMicMuted
        ? "muted"
        : cpuLoad >= 80 || (gpuLoad ?? 0) >= 85
          ? "hot"
          : toast?.level === "success"
            ? "happy"
            : "live";

  const isWide = width >= 660;

  const toastBorderColor =
    toast?.level === "error"
      ? theme.danger
      : toast?.level === "warning"
        ? theme.warning
        : toast?.level === "success"
          ? theme.success
          : theme.accent;

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.bg,
          paddingLeft: Math.max(12, insets.left),
          paddingRight: Math.max(12, insets.right),
          paddingTop: Math.max(8, insets.top),
          paddingBottom: Math.max(8, insets.bottom),
        },
      ]}
    >
      <View
        style={[
          styles.hudBar,
          !isWide && styles.hudBarCompact,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.statusCluster}>
          <BridgeMascot
            mood={mascotMood}
            size={30}
            onPress={() => setClockModalOpen(true)}
          />

          <View style={[styles.liveBadge, { backgroundColor: `${statusColor}1F` }]}>
            <View style={styles.dotWrap}>
              {isLive && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.dotRing,
                    {
                      borderColor: statusColor,
                      opacity: livePulse.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.75, 0],
                      }),
                      transform: [
                        {
                          scale: livePulse.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.9, 2.2],
                          }),
                        },
                      ],
                    },
                  ]}
                />
              )}
              <View style={[styles.dot, { backgroundColor: statusColor }]} />
            </View>
            <Text style={[styles.liveBadgeText, { color: statusColor }]}>{statusLabel}</Text>
          </View>

          {isWide && (
            <Text style={[styles.hostLabel, { color: theme.text }]} numberOfLines={1}>
              {creds?.hostName ?? "DeckBridge"}
            </Text>
          )}

          <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
            {creds?.useUsbAdb ? (
              <Cable size={11} color={theme.accent} />
            ) : (
              <Wifi size={11} color={theme.accent} />
            )}
            <Text style={[styles.metaChipText, { color: theme.textSecondary }]}>
              {creds?.useUsbAdb ? "USB" : "Wi-Fi"}
              {rttMs !== null ? ` · ${rttMs}ms` : ""}
            </Text>
          </View>

          <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
            {isCharging ? (
              <BatteryCharging size={11} color={theme.success} />
            ) : (
              <Battery size={11} color={batteryPct <= 20 ? theme.warning : theme.muted} />
            )}
            <Text style={[styles.metaChipText, { color: theme.textSecondary }]}>{batteryPct}%</Text>
          </View>
        </View>

        <View
          style={[
            styles.pagesCluster,
            { backgroundColor: theme.card, borderColor: theme.subtleBorder },
          ]}
        >
          {pages.map((p, idx) => {
            const active = idx === activePage;
            return (
              <Pressable
                key={p.id}
                onPress={() => setActivePage(idx)}
                style={[
                  styles.pagePill,
                  {
                    backgroundColor: active ? theme.accentStrong : "transparent",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pageText,
                    { color: active ? "#FFFFFF" : theme.muted },
                  ]}
                >
                  {p.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.actionsCluster}>
          <MainClockPill
            showDate={isWide}
            onPress={() => setClockModalOpen(true)}
          />

          {!isLive && creds && (
            <Pressable
              onPress={() => deckClient.connectWithCredentials(creds)}
              style={[
                styles.iconBtn,
                { backgroundColor: theme.warningBg, borderColor: theme.warningBorder },
              ]}
            >
              <RefreshCw size={15} color={theme.warning} />
            </Pressable>
          )}
          <Pressable
            onPress={() => router.push("/night-clock")}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.pillBg, borderColor: theme.subtleBorder },
            ]}
          >
            <Moon size={15} color={theme.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => router.push("/settings")}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.pillBg, borderColor: theme.subtleBorder },
            ]}
          >
            <Settings size={15} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>

      {toast && (
        <Animated.View
          style={[
            styles.toastWrap,
            {
              opacity: toastOpacity,
              transform: [{ translateY: toastSlideY }],
            },
          ]}
        >
          <Pressable
            onPress={() => showToast(null)}
            style={[
              styles.toastBanner,
              {
                backgroundColor: theme.cardElevated,
                borderColor: toastBorderColor,
              },
            ]}
          >
            <View style={[styles.toastAccent, { backgroundColor: toastBorderColor }]} />
            <View style={styles.toastTextWrap}>
              <Text style={[styles.toastTitle, { color: theme.text }]}>{toast.title}</Text>
              <Text style={[styles.toastBody, { color: theme.textSecondary }]}>{toast.body}</Text>
            </View>
            <X size={14} color={theme.muted} />
          </Pressable>
        </Animated.View>
      )}

      <View style={styles.pagerFrame} onLayout={handleGridLayout}>
        {pages.length === 0 ? (
          <View
            style={[
              styles.emptyState,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <BridgeMascot mood="scanning" size={76} showBubble />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Waiting for Desktop Deck Layout
            </Text>
            <Text style={[styles.emptySub, { color: theme.muted }]}>
              Connect to DeckBridge Desktop to sync your tiles or publish a layout from Deck Studio.
            </Text>
          </View>
        ) : (
          gridSize.width > 0 &&
          gridSize.height > 0 && (
            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handlePagerMomentumEnd}
              scrollEventThrottle={16}
            >
              {pages.map((pg) => (
                <View
                  key={pg.id}
                  style={{ width: gridSize.width, height: gridSize.height, position: "relative" }}
                >
                  {Array.from({ length: rows }).map((_, rIdx) =>
                    Array.from({ length: cols }).map((__, cIdx) => {
                      const occupied = pg.tiles.some(
                        (t) =>
                          cIdx >= t.col &&
                          cIdx < t.col + t.col_span &&
                          rIdx >= t.row &&
                          rIdx < t.row + t.row_span,
                      );
                      if (occupied) return null;
                      return (
                        <View
                          key={`slot-${pg.id}-${rIdx}-${cIdx}`}
                          style={[
                            styles.emptySlot,
                            {
                              left: cIdx * (cellWidth + GRID_GAP),
                              top: rIdx * (cellHeight + GRID_GAP),
                              width: cellWidth,
                              height: cellHeight,
                              backgroundColor: theme.emptyTile,
                              borderColor: theme.subtleBorder,
                            },
                          ]}
                        />
                      );
                    }),
                  )}

                  {pg.tiles.map((tile) => {
                    const colSpan = Math.max(1, Math.min(cols - tile.col, tile.col_span));
                    const rowSpan = Math.max(1, Math.min(rows - tile.row, tile.row_span));
                    const w = colSpan * cellWidth + (colSpan - 1) * GRID_GAP;
                    const h = rowSpan * cellHeight + (rowSpan - 1) * GRID_GAP;
                    const x = tile.col * (cellWidth + GRID_GAP);
                    const y = tile.row * (cellHeight + GRID_GAP);

                    return (
                      <View
                        key={tile.id}
                        style={{
                          position: "absolute",
                          left: x,
                          top: y,
                          width: w,
                          height: h,
                        }}
                      >
                        <TileRenderer
                          tile={tile}
                          onOpenProcessKiller={() => setProcModalOpen(true)}
                          onOpenNightClock={() => router.push("/night-clock")}
                        />
                      </View>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          )
        )}
      </View>

      <ProcessKillerModal
        visible={procModalOpen}
        onClose={() => setProcModalOpen(false)}
      />

      <DeskClockModal
        visible={clockModalOpen}
        onClose={() => setClockModalOpen(false)}
        onOpenNightClock={() => router.push("/night-clock")}
        mascotMood={mascotMood}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 8,
  },
  hudBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 8,
  },
  hudBarCompact: {
    flexWrap: "wrap",
  },
  statusCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 99,
  },
  dotWrap: {
    width: 10,
    height: 10,
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  dotRing: {
    position: "absolute",
    width: 8,
    height: 8,
    borderRadius: 99,
    borderWidth: 1.5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  liveBadgeText: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  hostLabel: {
    fontSize: 12,
    fontWeight: "700",
    maxWidth: 105,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  metaChipText: {
    fontSize: 10.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  pagesCluster: {
    flexDirection: "row",
    alignItems: "center",
    padding: 3,
    borderRadius: 10,
    borderWidth: 1,
    gap: 3,
  },
  pagePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 7,
  },
  pageText: {
    fontSize: 11,
    fontWeight: "700",
  },
  actionsCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  iconBtn: {
    width: 31,
    height: 29,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  toastWrap: {
    position: "absolute",
    top: 52,
    alignSelf: "center",
    zIndex: 40,
    maxWidth: "82%",
  },
  toastBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingRight: 12,
    paddingVertical: 9,
    overflow: "hidden",
  },
  toastAccent: {
    width: 4,
    alignSelf: "stretch",
  },
  toastTextWrap: {
    flexShrink: 1,
    paddingLeft: 2,
  },
  toastTitle: {
    fontSize: 12,
    fontWeight: "700",
  },
  toastBody: {
    fontSize: 11,
    marginTop: 1,
  },
  pagerFrame: {
    flex: 1,
  },
  emptySlot: {
    position: "absolute",
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  emptyState: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: "center",
    maxWidth: 360,
  },
});
