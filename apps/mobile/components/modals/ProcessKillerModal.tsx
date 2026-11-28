import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Skull, X } from "lucide-react-native";
import { useDeckStore, useTelemetryStore } from "../../store/useDeckStore";
import { deckClient } from "../../services/deckClient";
import { useAppTheme } from "../../hooks/useAppTheme";

interface ProcessKillerModalProps {
  visible: boolean;
  onClose: () => void;
}

export function ProcessKillerModal({ visible, onClose }: ProcessKillerModalProps) {
  const theme = useAppTheme();
  const processes = useTelemetryStore((s) => s.topProcesses);
  const confirmKill = useDeckStore((s) => s.prefs.confirmProcessKill);
  const [armedPid, setArmedPid] = useState<number | null>(null);

  const handleKill = async (pid: number) => {
    if (confirmKill && armedPid !== pid) {
      setArmedPid(pid);
      return;
    }
    setArmedPid(null);
    await deckClient.invokeAction("system.process_kill", {
      kind: "process_kill",
      pid,
    });
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.modalBackdrop }]}>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Skull size={18} color="#EF4444" />
              <Text style={[styles.title, { color: theme.text }]}>Top Processes</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={theme.muted} />
            </Pressable>
          </View>

          <ScrollView style={styles.list}>
            {processes.map((proc) => {
              const isArmed = armedPid === proc.pid;
              const protectedPid = proc.pid <= 4;
              return (
                <View
                  key={proc.pid}
                  style={[styles.row, { borderBottomColor: theme.subtleBorder }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.procName, { color: theme.text }]} numberOfLines={1}>
                      {proc.name}
                    </Text>
                    <Text style={[styles.procMeta, { color: theme.muted }]}>
                      PID {proc.pid} • {proc.cpu_pct.toFixed(1)}% CPU • {proc.ram_mb} MB
                    </Text>
                  </View>

                  <Pressable
                    disabled={protectedPid}
                    onPress={() => void handleKill(proc.pid)}
                    style={[
                      styles.killBtn,
                      { backgroundColor: theme.dangerBg, borderColor: theme.dangerBorder },
                      isArmed && styles.killBtnArmed,
                      protectedPid && styles.killBtnDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.killText,
                        { color: isArmed ? "#FFFFFF" : theme.dangerText },
                      ]}
                    >
                      {protectedPid ? "Protected" : isArmed ? "Confirm?" : "Kill"}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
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
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "85%",
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 16, fontWeight: "700" },
  closeBtn: { padding: 4 },
  list: { gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  procName: { fontSize: 14, fontWeight: "600" },
  procMeta: { fontSize: 12, marginTop: 2 },
  killBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  killBtnArmed: {
    backgroundColor: "#DC2626",
    borderColor: "#EF4444",
  },
  killBtnDisabled: {
    opacity: 0.35,
  },
  killText: { fontSize: 12, fontWeight: "700" },
});
