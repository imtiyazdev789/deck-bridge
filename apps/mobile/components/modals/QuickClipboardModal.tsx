import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Copy, Send, X } from "lucide-react-native";
import { deckClient } from "../../services/deckClient";
import { useAppTheme } from "../../hooks/useAppTheme";

interface QuickClipboardModalProps {
  visible: boolean;
  onClose: () => void;
}

const QUICK_SNIPPETS = [
  "git status",
  "pnpm typecheck",
  "pnpm dev",
  "cargo test",
];

export function QuickClipboardModal({ visible, onClose }: QuickClipboardModalProps) {
  const theme = useAppTheme();
  const [text, setText] = useState("");
  const accent = "#38BDF8";

  const sendText = async (payload: string) => {
    const trimmed = payload;
    if (!trimmed.trim()) return;
    await deckClient.invokeAction("system.clipboard_copy", {
      kind: "clipboard_copy",
      text: trimmed,
    });
    setText("");
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.modalBackdrop }]}>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={[styles.iconBox, { backgroundColor: `${accent}22` }]}>
                <Copy size={17} color={accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: theme.text }]}>Copy to PC Clipboard</Text>
                <Text style={[styles.subtitle, { color: theme.muted }]}>
                  Send text or a command directly to your workstation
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

          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Paste or type text to copy to PC..."
            placeholderTextColor={theme.muted}
            multiline
            style={[
              styles.input,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />

          <View style={styles.presetsRow}>
            {QUICK_SNIPPETS.map((snippet) => (
              <Pressable
                key={snippet}
                onPress={() => void sendText(snippet)}
                style={({ pressed }) => [
                  styles.presetChip,
                  {
                    backgroundColor: pressed ? `${accent}26` : theme.pillBg,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.presetText, { color: theme.textSecondary }]}>{snippet}</Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            disabled={!text.trim()}
            onPress={() => void sendText(text)}
            style={({ pressed }) => [
              styles.sendBtn,
              {
                backgroundColor: !text.trim()
                  ? theme.pillBg
                  : pressed
                    ? "#0284C7"
                    : accent,
                opacity: !text.trim() ? 0.5 : 1,
              },
            ]}
          >
            <Send size={15} color={!text.trim() ? theme.muted : "#04121E"} />
            <Text
              style={[
                styles.sendText,
                { color: !text.trim() ? theme.muted : "#04121E" },
              ]}
            >
              Send to PC Clipboard
            </Text>
          </Pressable>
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
    maxWidth: 440,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  titleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: 15,
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 11.5,
  },
  closeBtn: {
    padding: 7,
    borderRadius: 10,
  },
  input: {
    minHeight: 72,
    maxHeight: 120,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    fontSize: 13,
    textAlignVertical: "top",
  },
  presetsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  presetChip: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  presetText: {
    fontSize: 11,
    fontFamily: "monospace",
  },
  sendBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 12,
    paddingVertical: 11,
  },
  sendText: {
    fontSize: 13,
    fontWeight: "800",
  },
});
