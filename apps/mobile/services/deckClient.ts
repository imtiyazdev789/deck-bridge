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
      useConnectionStore.getState().setStatus(status, detail);
    });

    this.ws.onLatency((rtt) => {
      useConnectionStore.getState().setRttMs(rtt);
    });

    this.ws.onMessage((msg) => {
      switch (msg.type) {
        case "auth_ok":
          useDeckStore.getState().setLayout(msg.active_layout);
          useDeckStore.getState().setTileStates(msg.tile_states);
          void this.pushHealthSample();
          break;
        case "layout_updated":
          useDeckStore.getState().setLayout(msg.layout);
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
    await this.ws.invokeAction(actionId, params);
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
