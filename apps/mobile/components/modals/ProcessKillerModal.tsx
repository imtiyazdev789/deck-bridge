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

  const handleClose = () => {
    setArmedPid(null);
    onClose();
  };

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
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.modalBackdrop }]}>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={[styles.iconBox, { backgroundColor: theme.dangerBg }]}>
                <Skull size={17} color={theme.danger} />
              </View>
              <View>
                <Text style={[styles.title, { color: theme.text }]}>Top Processes</Text>
                <Text style={[styles.subtitle, { color: theme.muted }]}>
                  {confirmKill ? "Tap once to arm, twice to terminate" : "1-tap terminate active"}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={handleClose}
              style={[styles.closeBtn, { backgroundColor: theme.pillBg }]}
            >
              <X size={18} color={theme.muted} />
            </Pressable>
          </View>

          <ScrollView style={styles.list}>
            {processes.map((proc) => {
              const isArmed = armedPid === proc.pid;
              const protectedPid = proc.pid <= 4;
              return (
                <View
                  key={proc.pid}
                  style={[
                    styles.row,
                    {
                      backgroundColor: isArmed ? theme.dangerBg : theme.surface,
                      borderColor: isArmed ? theme.dangerBorder : theme.subtleBorder,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.procName, { color: theme.text }]} numberOfLines={1}>
                      {proc.name}
                    </Text>
                    <Text style={[styles.procMeta, { color: theme.muted }]}>
                      PID {proc.pid} · {proc.cpu_pct.toFixed(1)}% CPU · {proc.ram_mb} MB
                    </Text>
                  </View>

                  <Pressable
                    disabled={protectedPid}
                    onPress={() => void handleKill(proc.pid)}
                    style={[
                      styles.killBtn,
                      {
                        backgroundColor: isArmed ? theme.danger : theme.dangerBg,
                        borderColor: theme.dangerBorder,
                      },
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
    maxWidth: 500,
    maxHeight: "86%",
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  title: { fontSize: 16, fontWeight: "800" },
  subtitle: { fontSize: 11, marginTop: 1 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  list: { flexGrow: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  procName: { fontSize: 13.5, fontWeight: "700" },
  procMeta: { fontSize: 11.5, marginTop: 2, fontVariant: ["tabular-nums"] },
  killBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  killBtnDisabled: {
    opacity: 0.35,
  },
  killText: { fontSize: 12, fontWeight: "700" },
});
