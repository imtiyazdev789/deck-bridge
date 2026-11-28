import { useColorScheme } from "react-native";
import { useDeckStore } from "../store/useDeckStore";

export interface AppThemeColors {
  isDark: boolean;
  bg: string;
  card: string;
  tile: string;
  tilePressed: string;
  emptyTile: string;
  border: string;
  subtleBorder: string;
  text: string;
  textSecondary: string;
  muted: string;
  inputBg: string;
  pillBg: string;
  modalBackdrop: string;
  dangerBg: string;
  dangerBorder: string;
  dangerText: string;
  adbBg: string;
  adbBorder: string;
  adbText: string;
}

const DARK_THEME: AppThemeColors = {
  isDark: true,
  bg: "#000000",
  card: "#0A0A0A",
  tile: "#070707",
  tilePressed: "#141414",
  emptyTile: "#020202",
  border: "#262626",
  subtleBorder: "#141414",
  text: "#FFFFFF",
  textSecondary: "#D4D4D4",
  muted: "#737373",
  inputBg: "#050505",
  pillBg: "#141414",
  modalBackdrop: "rgba(0,0,0,0.88)",
  dangerBg: "#1C0B0B",
  dangerBorder: "#7F1D1D",
  dangerText: "#FCA5A5",
  adbBg: "#082F49",
  adbBorder: "#0369A1",
  adbText: "#38BDF8",
};

const LIGHT_THEME: AppThemeColors = {
  isDark: false,
  bg: "#F8FAFC",
  card: "#FFFFFF",
  tile: "#FFFFFF",
  tilePressed: "#E2E8F0",
  emptyTile: "#F1F5F9",
  border: "#E2E8F0",
  subtleBorder: "#CBD5E1",
  text: "#0F172A",
  textSecondary: "#334155",
  muted: "#64748B",
  inputBg: "#F1F5F9",
  pillBg: "#E2E8F0",
  modalBackdrop: "rgba(15,23,42,0.65)",
  dangerBg: "#FEF2F2",
  dangerBorder: "#FECACA",
  dangerText: "#DC2626",
  adbBg: "#E0F2FE",
  adbBorder: "#7DD3FC",
  adbText: "#0284C7",
};

export function useAppTheme(): AppThemeColors {
  const systemScheme = useColorScheme();
  const mode = useDeckStore((s) => s.prefs.themeMode);
  const resolvedDark = mode === "system" ? systemScheme !== "light" : mode === "dark";
  return resolvedDark ? DARK_THEME : LIGHT_THEME;
}
