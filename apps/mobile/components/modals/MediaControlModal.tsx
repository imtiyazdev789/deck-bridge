import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Music,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react-native";
import { useTelemetryStore } from "../../store/useDeckStore";
import { deckClient } from "../../services/deckClient";
import { useAppTheme } from "../../hooks/useAppTheme";
import { TouchSlider, formatMediaTime } from "../widgets/TileRenderer";

interface MediaControlModalProps {
  visible: boolean;
  onClose: () => void;
}

export function MediaControlModal({ visible, onClose }: MediaControlModalProps) {
  const theme = useAppTheme();
  const media = useTelemetryStore((s) => s.media);
  const [scrubPct, setScrubPct] = useState<number | null>(null);
  const [volumePct, setVolumePct] = useState(50);
  const lastSeekSentMs = useRef(0);
  const lastVolSentMs = useRef(0);
  const clearScrubTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (clearScrubTimer.current) clearTimeout(clearScrubTimer.current);
    };
  }, []);

  const hasDuration = Boolean(media && media.duration_ms > 0);
  const livePct =
    media && media.duration_ms > 0
      ? Math.min(100, Math.max(0, Math.round((media.position_ms / media.duration_ms) * 100)))
      : 0;
  const displayPct = scrubPct ?? livePct;
  const displayPosMs =
    media && media.duration_ms > 0 && scrubPct !== null
      ? Math.round((scrubPct / 100) * media.duration_ms)
      : (media?.position_ms ?? 0);

  const sendSeekMs = (positionMs: number, force = true) => {
    if (!media || media.duration_ms <= 0 || !media.can_seek) return;
    const now = Date.now();
    if (!force && now - lastSeekSentMs.current < 140) return;
    lastSeekSentMs.current = now;
    const clamped = Math.max(0, Math.min(media.duration_ms, Math.round(positionMs)));
    void deckClient.invokeAction("system.media_seek", {
      kind: "media_seek",
      position_ms: clamped,
    });
  };

  const sendVolume = (pct: number, force = false) => {
    const now = Date.now();
    if (!force && now - lastVolSentMs.current < 90) return;
    lastVolSentMs.current = now;
    void deckClient.invokeAction("system.volume_set", {
      kind: "volume_set",
      level_pct: pct,
    });
  };

  const jumpSeconds = (deltaSecs: number) => {
    if (!media || !media.can_seek || media.duration_ms <= 0) return;
    const targetMs = Math.max(
      0,
      Math.min(media.duration_ms, media.position_ms + deltaSecs * 1000),
    );
    sendSeekMs(targetMs, true);
  };

  const accent = "#EC4899";
  const isPlaying = Boolean(media?.playing);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.modalBackdrop }]}>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={[styles.iconBox, { backgroundColor: `${accent}22` }]}>
                <Music size={18} color={accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.headerTitle, { color: theme.text }]}>Media Controls</Text>
                <Text style={[styles.headerSub, { color: theme.muted }]} numberOfLines={1}>
                  {media
                    ? `${media.source_app} · ${isPlaying ? "Playing" : "Paused"}`
                    : "No active player on PC"}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.pillBg }]}
            >
              <X size={18} color={theme.muted} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.trackCard,
                { backgroundColor: theme.surface, borderColor: theme.subtleBorder },
              ]}
            >
              <Text style={[styles.trackTitle, { color: theme.text }]} numberOfLines={2}>
                {media ? media.title : "Nothing Playing"}
              </Text>
              <Text style={[styles.trackArtist, { color: theme.textSecondary }]} numberOfLines={1}>
                {media?.artist
                  ? media.artist
                  : media
                    ? `Playing in ${media.source_app}`
                    : "Start YouTube, Spotify or VLC on PC to control playback"}
              </Text>

              <View style={styles.sliderSection}>
                <TouchSlider
                  valuePct={displayPct}
                  disabled={!media?.can_seek || !hasDuration}
                  accent={accent}
                  trackColor={theme.pillBg}
                  thumbBorderColor={theme.card}
                  onChange={(pct) => {
                    if (clearScrubTimer.current) {
                      clearTimeout(clearScrubTimer.current);
                      clearScrubTimer.current = null;
                    }
                    setScrubPct(pct);
                    if (media && media.duration_ms > 0) {
                      sendSeekMs((pct / 100) * media.duration_ms, false);
                    }
                  }}
                  onCommit={(pct) => {
                    setScrubPct(pct);
                    if (media && media.duration_ms > 0) {
                      sendSeekMs((pct / 100) * media.duration_ms, true);
                    }
                    clearScrubTimer.current = setTimeout(() => {
                      setScrubPct(null);
                    }, 350);
                  }}
                />
                <View style={styles.timeRow}>
                  <Text style={[styles.timeText, { color: theme.textSecondary }]}>
                    {hasDuration ? formatMediaTime(displayPosMs) : "--:--"}
                  </Text>
                  <Text style={[styles.timeText, { color: theme.muted }]}>
                    {hasDuration ? formatMediaTime(media?.duration_ms ?? 0) : "--:--"}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.transportRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.transportBtn,
                  {
                    backgroundColor: pressed ? theme.tilePressed : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => void deckClient.invokeAction("system.media_prev")}
              >
                <SkipBack size={18} color={theme.textSecondary} />
              </Pressable>

              <Pressable
                disabled={!media?.can_seek || !hasDuration}
                style={({ pressed }) => [
                  styles.jumpBtn,
                  {
                    backgroundColor: pressed ? theme.tilePressed : theme.surface,
                    borderColor: theme.border,
                    opacity: !media?.can_seek || !hasDuration ? 0.45 : 1,
                  },
                ]}
                onPress={() => jumpSeconds(-10)}
              >
                <RotateCcw size={15} color={theme.textSecondary} />
                <Text style={[styles.jumpText, { color: theme.textSecondary }]}>10s</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.playBtn,
                  {
                    backgroundColor: pressed ? accent : `${accent}2E`,
                    borderColor: `${accent}88`,
                  },
                ]}
                onPress={() => void deckClient.invokeAction("system.media_play_pause")}
              >
                {isPlaying ? (
                  <Pause size={24} color={accent} fill={`${accent}44`} />
                ) : (
                  <Play size={24} color={accent} fill={`${accent}44`} />
                )}
              </Pressable>

              <Pressable
                disabled={!media?.can_seek || !hasDuration}
                style={({ pressed }) => [
                  styles.jumpBtn,
                  {
                    backgroundColor: pressed ? theme.tilePressed : theme.surface,
                    borderColor: theme.border,
                    opacity: !media?.can_seek || !hasDuration ? 0.45 : 1,
                  },
                ]}
                onPress={() => jumpSeconds(10)}
              >
                <RotateCw size={15} color={theme.textSecondary} />
                <Text style={[styles.jumpText, { color: theme.textSecondary }]}>10s</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.transportBtn,
                  {
                    backgroundColor: pressed ? theme.tilePressed : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => void deckClient.invokeAction("system.media_next")}
              >
                <SkipForward size={18} color={theme.textSecondary} />
              </Pressable>
            </View>

            <View
              style={[
                styles.volCard,
                { backgroundColor: theme.surface, borderColor: theme.subtleBorder },
              ]}
            >
              <View style={styles.volHeader}>
                <View style={styles.volLabelRow}>
                  <Volume2 size={15} color="#14B8A6" />
                  <Text style={[styles.volTitle, { color: theme.text }]}>PC Audio</Text>
                </View>
                <Text style={[styles.volVal, { color: "#14B8A6" }]}>{volumePct}%</Text>
                <Pressable
                  onPress={() => void deckClient.invokeAction("system.mute")}
                  style={({ pressed }) => [
                    styles.muteChip,
                    {
                      backgroundColor: pressed ? theme.dangerBg : theme.pillBg,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <VolumeX size={13} color={theme.textSecondary} />
                  <Text style={[styles.muteChipText, { color: theme.textSecondary }]}>Mute</Text>
                </Pressable>
              </View>
              <TouchSlider
                valuePct={volumePct}
                accent="#14B8A6"
                trackColor={theme.pillBg}
                thumbBorderColor={theme.card}
                onChange={(pct) => {
                  setVolumePct(pct);
                  sendVolume(pct, false);
                }}
                onCommit={(pct) => {
                  setVolumePct(pct);
                  sendVolume(pct, true);
                }}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  card: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "92%",
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  titleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  headerSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  closeBtn: {
    padding: 7,
    borderRadius: 10,
  },
  scrollContent: {
    gap: 12,
  },
  trackCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  trackTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  trackArtist: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  sliderSection: {
    marginTop: 8,
    gap: 2,
  },
  timeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  timeText: {
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  transportRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  transportBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  jumpBtn: {
    flexDirection: "row",
    gap: 4,
    height: 44,
    paddingHorizontal: 11,
    borderRadius: 13,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  jumpText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  playBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  volCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  volHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  volLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  volTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  volVal: {
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  muteChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  muteChipText: {
    fontSize: 11,
    fontWeight: "700",
  },
});
