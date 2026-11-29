import { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Check, ShieldAlert, X } from "lucide-react-native";
import { useApprovalStore } from "../../store/useDeckStore";
import { deckClient } from "../../services/deckClient";
import { useAppTheme } from "../../hooks/useAppTheme";

export function ApprovalModal() {
  const theme = useAppTheme();
  const prompt = useApprovalStore((s) => s.prompt);
  const [remainingSec, setRemainingSec] = useState(60);
  const [totalSec, setTotalSec] = useState(60);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!prompt) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 650,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    const initial = Math.max(1, Math.ceil((prompt.expiresAtMs - Date.now()) / 1000));
    setTotalSec(initial);
    const update = () => {
      setRemainingSec(Math.max(0, Math.ceil((prompt.expiresAtMs - Date.now()) / 1000)));
    };
    update();
    const timer = setInterval(update, 500);
    return () => {
      loop.stop();
      clearInterval(timer);
    };
  }, [prompt, pulseAnim]);

  if (!prompt) return null;

  const progressPct = Math.max(0, Math.min(100, (remainingSec / totalSec) * 100));

  return (
    <Modal visible transparent animationType="slide">
      <View style={[styles.backdrop, { backgroundColor: theme.modalBackdrop }]}>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.warning }]}>
          <View style={styles.header}>
            <Animated.View
              style={[
                styles.badge,
                { backgroundColor: theme.warningBg, transform: [{ scale: pulseAnim }] },
              ]}
            >
              <ShieldAlert size={16} color={theme.warning} />
              <Text style={[styles.source, { color: theme.warning }]}>{prompt.source}</Text>
            </Animated.View>
            <Text style={[styles.timer, { color: theme.muted }]}>{remainingSec}s left</Text>
          </View>

          <View style={[styles.progressTrack, { backgroundColor: theme.pillBg }]}>
            <View
              style={[
                styles.progressFill,
                { backgroundColor: theme.warning, width: `${progressPct}%` },
              ]}
            />
          </View>

          <Text style={[styles.title, { color: theme.text }]}>{prompt.title}</Text>

          <ScrollView
            style={[
              styles.detailBox,
              { backgroundColor: theme.surface, borderColor: theme.subtleBorder },
            ]}
          >
            <Text style={[styles.detailText, { color: theme.textSecondary }]}>
              {prompt.detail}
            </Text>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              onPress={() => deckClient.respondApproval(prompt.approvalId, false)}
              style={[
                styles.btn,
                {
                  backgroundColor: theme.dangerBg,
                  borderColor: theme.dangerBorder,
                  borderWidth: 1,
                },
              ]}
            >
              <X size={17} color={theme.dangerText} />
              <Text style={[styles.denyText, { color: theme.dangerText }]}>Deny</Text>
            </Pressable>
            <Pressable
              onPress={() => deckClient.respondApproval(prompt.approvalId, true)}
              style={[styles.btn, { backgroundColor: theme.success }]}
            >
              <Check size={17} color="#FFFFFF" />
              <Text style={styles.allowText}>Allow</Text>
            </Pressable>
          </View>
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
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 500,
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 20,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  source: { fontSize: 12, fontWeight: "700" },
  timer: { fontFamily: "monospace", fontSize: 12.5, fontWeight: "700" },
  progressTrack: {
    height: 4,
    borderRadius: 99,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
  },
  title: { fontSize: 18, fontWeight: "800" },
  detailBox: {
    maxHeight: 140,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  detailText: { fontFamily: "monospace", fontSize: 13 },
  actions: { flexDirection: "row", gap: 12, marginTop: 4 },
  btn: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    paddingVertical: 14,
  },
  denyText: { fontSize: 15, fontWeight: "700" },
  allowText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});
