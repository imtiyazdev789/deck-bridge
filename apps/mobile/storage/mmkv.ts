import { createMMKV } from "react-native-mmkv";
import type { DeckLayout } from "@deckbridge/protocol";

const mmkv = createMMKV({ id: "deckbridge-cache" });

const KEY_LAYOUT = "cached_layout_v2";
const KEY_PREFS = "mobile_prefs_v2";

export type MobileThemePreference = "system" | "dark" | "light";

export interface MobilePreferences {
  themeMode: MobileThemePreference;
  keepAwake: boolean;
  autoNightClock: boolean;
  nightClockLuxThreshold: number;
  dimBrightnessFloor: number;
  thermalThrottleEnabled: boolean;
  volumeKeyPaging: boolean;
  hapticsEnabled: boolean;
  confirmProcessKill: boolean;
}

export const DEFAULT_PREFS: MobilePreferences = {
  themeMode: "dark",
  keepAwake: true,
  autoNightClock: false,
  nightClockLuxThreshold: 12,
  dimBrightnessFloor: 0.04,
  thermalThrottleEnabled: true,
  volumeKeyPaging: false,
  hapticsEnabled: true,
  confirmProcessKill: true,
};

export function saveCachedLayout(layout: DeckLayout): void {
  mmkv.set(KEY_LAYOUT, JSON.stringify(layout));
}

export function getCachedLayout(): DeckLayout | null {
  const raw = mmkv.getString(KEY_LAYOUT);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DeckLayout;
  } catch {
    return null;
  }
}

export function clearCachedLayout(): void {
  mmkv.remove(KEY_LAYOUT);
}

export function savePreferences(prefs: MobilePreferences): void {
  mmkv.set(KEY_PREFS, JSON.stringify(prefs));
}

export function getPreferences(): MobilePreferences {
  const raw = mmkv.getString(KEY_PREFS);
  if (!raw) return DEFAULT_PREFS;
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<MobilePreferences>) };
  } catch {
    return DEFAULT_PREFS;
  }
}
