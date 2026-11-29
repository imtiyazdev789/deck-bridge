import * as Haptics from "expo-haptics";
import * as Brightness from "expo-brightness";
import {
  DeckBridgeWsClient,
  PROTO_VERSION,
  type ActionParams,
  type HapticKind,
} from "@deckbridge/protocol";
import { getBatteryHealthAsync } from "../modules/deckbridge-native";
import type { StoredCredentials } from "../storage/auth";
import {
  mobileAlerts,
  useApprovalStore,
  useConnectionStore,
  useDeckStore,
  useHealthStore,
  useTelemetryStore,
} from "../store/useDeckStore";

class MobileDeckService {
  private readonly ws = new DeckBridgeWsClient();
  private healthTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.ws.onStatusChange((status, detail) => {
      const prevStatus = useConnectionStore.getState().status;
      useConnectionStore.getState().setStatus(status, detail);
      if (status === "revoked") {
        mobileAlerts.error("Device Access Revoked", "Re-pair this phone from DeckBridge Desktop");
      } else if (status === "error" && detail && prevStatus !== "error") {
        mobileAlerts.error("Connection Error", detail);
      }
    });

    this.ws.onLatency((rtt) => {
      useConnectionStore.getState().setRttMs(rtt);
    });

    this.ws.onMessage((msg) => {
      switch (msg.type) {
        case "auth_ok": {
          const hostName = useConnectionStore.getState().credentials?.hostName ?? "PC";
          useDeckStore.getState().setLayout(msg.active_layout);
          useDeckStore.getState().setTileStates(msg.tile_states);
          mobileAlerts.success("Connected", `Live link active with ${hostName}`);
          void this.pushHealthSample();
          break;
        }
        case "layout_updated":
          useDeckStore.getState().setLayout(msg.layout);
          mobileAlerts.info("Deck Updated", "Applied layout changes from Desktop");
          break;
        case "tile_state_updated":
          useDeckStore.getState().upsertTileState(msg.state);
          break;
        case "telemetry_fast_tick":
          useTelemetryStore.getState().applyFast(msg);
          break;
        case "telemetry_slow_tick":
          useTelemetryStore.getState().applySlow(msg);
          break;
        case "approval_prompt":
          void this.triggerHaptic("warning");
          useApprovalStore.getState().setPrompt({
            approvalId: msg.approval_id,
            source: msg.source,
            title: msg.title,
            detail: msg.detail,
            expiresAtMs: msg.expires_at_ms,
          });
          break;
        case "approval_resolved": {
          const cur = useApprovalStore.getState().prompt;
          if (cur && cur.approvalId === msg.approval_id) {
            useApprovalStore.getState().setPrompt(null);
          }
          break;
        }
        case "notification_toast":
          useDeckStore.getState().showToast({
            title: msg.title,
            body: msg.body,
            level: msg.level,
          });
          break;
        case "action_result":
          if (msg.haptic) {
            void this.triggerHaptic(msg.haptic);
          }
          if (!msg.ok && msg.error) {
            useDeckStore.getState().showToast({
              title: "Action Failed",
              body: msg.error,
              level: "error",
            });
          }
          break;
      }
    });
  }

  connectWithCredentials(creds: StoredCredentials): void {
    this.init();
    useConnectionStore.getState().setCredentials(creds);
    const targetHost = creds.useUsbAdb ? "127.0.0.1" : creds.host;
    this.ws.connect(targetHost, creds.port, {
      deviceId: creds.deviceId,
      token: creds.token,
      appVersion: "2.0.0",
      protocolVersion: PROTO_VERSION,
      expectedHostFp: creds.hostFp,
    });
    this.startHealthLoop();
  }

  disconnect(): void {
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }
    this.ws.disconnect();
  }

  async invokeAction(actionId: string, params?: ActionParams): Promise<void> {
    await this.triggerHaptic("light");
    const res = await this.ws.invokeAction(actionId, params);
    const isContinuous =
      actionId === "system.volume_set" || actionId === "system.media_seek";
    if (res.ok && !isContinuous && actionId !== "system.media_play_pause" && actionId !== "system.media_next" && actionId !== "system.media_prev") {
      const label =
        actionId === "system.clipboard_copy"
          ? "Copied to PC Clipboard"
          : actionId === "system.audio_output_set"
            ? "Audio Output Switched"
            : actionId === "system.lock_screen"
              ? "PC Locked"
              : actionId === "system.obs_control"
                ? "OBS Updated"
                : actionId === "system.docker_control"
                  ? "Container Updated"
                  : actionId === "system.process_kill"
                    ? "Process Terminated"
                    : "Action Executed";
      mobileAlerts.success(label);
    }
  }

  respondApproval(approvalId: string, approved: boolean): void {
    void this.triggerHaptic(approved ? "success" : "medium");
    this.ws.respondApproval(approvalId, approved);
    useApprovalStore.getState().setPrompt(null);
  }

  private startHealthLoop(): void {
    if (this.healthTimer) clearInterval(this.healthTimer);
    void this.pushHealthSample();
    this.healthTimer = setInterval(() => {
      void this.pushHealthSample();
    }, 30_000);
  }

  async pushHealthSample(): Promise<void> {
    const sample = await getBatteryHealthAsync();
    useHealthStore.getState().setDeviceHealth({
      batteryPct: sample.levelPct,
      isCharging: sample.isCharging,
      tempCelsius: sample.tempCelsius,
      thermalStatus: sample.thermalStatus,
    });

    const prefs = useDeckStore.getState().prefs;
    if (
      prefs.thermalThrottleEnabled &&
      sample.tempCelsius !== null &&
      sample.tempCelsius >= 38.0
    ) {
      try {
        await Brightness.setBrightnessAsync(Math.max(0.05, prefs.dimBrightnessFloor));
      } catch {
        // Ignore if brightness permission wasn't granted.
      }
    }

    this.ws.sendDeviceHealth({
      battery_pct: sample.levelPct,
      is_charging: sample.isCharging,
      temp_celsius: sample.tempCelsius,
      thermal_status: sample.thermalStatus,
    });
  }

  private async triggerHaptic(kind: HapticKind): Promise<void> {
    if (!useDeckStore.getState().prefs.hapticsEnabled) return;
    try {
      switch (kind) {
        case "light":
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          break;
        case "medium":
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          break;
        case "success":
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          break;
        case "warning":
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          break;
        case "error":
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          break;
      }
    } catch {
      // Ignore haptics errors on devices without vibrators.
    }
  }
}

export const deckClient = new MobileDeckService();
