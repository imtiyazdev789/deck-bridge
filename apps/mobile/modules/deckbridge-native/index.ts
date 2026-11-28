import { EventSubscription, requireOptionalNativeModule } from "expo-modules-core";
import type { AndroidThermalStatus } from "@deckbridge/protocol";

export interface BatteryHealthResult {
  levelPct: number;
  isCharging: boolean;
  tempCelsius: number | null;
  thermalStatus: AndroidThermalStatus | null;
}

export interface DiscoveredHostEvent {
  hostName: string;
  hostIp: string;
  port: number;
  fp: string;
}

export interface VolumePageEvent {
  direction: "next" | "prev";
}

interface NativeDeckBridgeSpec {
  getBatteryHealthAsync(): Promise<BatteryHealthResult>;
  startNsdDiscovery(serviceType: string): Promise<void>;
  stopNsdDiscovery(): Promise<void>;
  setVolumeKeyPagingEnabled(enabled: boolean): Promise<void>;
  addListener?(eventName: string, listener: (payload: unknown) => void): EventSubscription;
}

const nativeModule = requireOptionalNativeModule<NativeDeckBridgeSpec>("DeckBridgeNative");

export async function getBatteryHealthAsync(): Promise<BatteryHealthResult> {
  if (!nativeModule) {
    return {
      levelPct: 100,
      isCharging: false,
      tempCelsius: null,
      thermalStatus: null,
    };
  }
  return nativeModule.getBatteryHealthAsync();
}

export async function startNsdDiscovery(serviceType = "_deckbridge._tcp."): Promise<void> {
  if (!nativeModule) return;
  await nativeModule.startNsdDiscovery(serviceType);
}

export async function stopNsdDiscovery(): Promise<void> {
  if (!nativeModule) return;
  await nativeModule.stopNsdDiscovery();
}

export async function setVolumeKeyPagingEnabled(enabled: boolean): Promise<void> {
  if (!nativeModule) return;
  await nativeModule.setVolumeKeyPagingEnabled(enabled);
}

export function addHostDiscoveredListener(
  cb: (host: DiscoveredHostEvent) => void,
): EventSubscription | null {
  if (!nativeModule?.addListener) return null;
  return nativeModule.addListener("onServiceDiscovered", (payload) => {
    cb(payload as DiscoveredHostEvent);
  });
}

export function addVolumePageListener(
  cb: (event: VolumePageEvent) => void,
): EventSubscription | null {
  if (!nativeModule?.addListener) return null;
  return nativeModule.addListener("onVolumePageKey", (payload) => {
    cb(payload as VolumePageEvent);
  });
}
