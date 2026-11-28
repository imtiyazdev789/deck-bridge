import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ShieldAlert } from "lucide-react-native";
import { useApprovalStore } from "../../store/useDeckStore";
import { deckClient } from "../../services/deckClient";
import { useAppTheme } from "../../hooks/useAppTheme";

export function ApprovalModal() {
  const theme = useAppTheme();
  const prompt = useApprovalStore((s) => s.prompt);
  const [remainingSec, setRemainingSec] = useState(60);

  useEffect(() => {
    if (!prompt) return;
    const update = () => {
      setRemainingSec(Math.max(0, Math.ceil((prompt.expiresAtMs - Date.now()) / 1000)));
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [prompt]);

  if (!prompt) return null;

  return (
    <Modal visible transparent animationType="slide">
      <View style={[styles.backdrop, { backgroundColor: theme.modalBackdrop }]}>
        <View style={[styles.card, { backgroundColor: theme.card }]}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <ShieldAlert size={16} color="#D97706" />
              <Text style={styles.source}>{prompt.source}</Text>
            </View>
            <Text style={[styles.timer, { color: theme.muted }]}>{remainingSec}s</Text>
          </View>

          <Text style={[styles.title, { color: theme.text }]}>{prompt.title}</Text>

          <ScrollView style={[styles.detailBox, { backgroundColor: theme.pillBg }]}>
            <Text style={[styles.detailText, { color: theme.textSecondary }]}>
              {prompt.detail}
            </Text>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              onPress={() => deckClient.respondApproval(prompt.approvalId, false)}
              style={[
                styles.btn,
                { backgroundColor: theme.dangerBg, borderColor: theme.dangerBorder, borderWidth: 1 },
              ]}
            >
              <Text style={[styles.denyText, { color: theme.dangerText }]}>Deny</Text>
            </Pressable>
            <Pressable
              onPress={() => deckClient.respondApproval(prompt.approvalId, true)}
              style={[styles.btn, styles.allowBtn]}
            >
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
    borderColor: "#F59E0B",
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
    backgroundColor: "rgba(245, 158, 11, 0.16)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  source: { color: "#D97706", fontSize: 12, fontWeight: "700" },
  timer: { fontFamily: "monospace", fontSize: 13 },
  title: { fontSize: 18, fontWeight: "700" },
  detailBox: {
    maxHeight: 140,
    borderRadius: 12,
    padding: 12,
  },
  detailText: { fontFamily: "monospace", fontSize: 13 },
  actions: { flexDirection: "row", gap: 12, marginTop: 4 },
  btn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  allowBtn: {
    backgroundColor: "#16A34A",
  },
  denyText: { fontSize: 15, fontWeight: "700" },
  allowText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});
