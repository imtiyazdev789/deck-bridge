import { useColorScheme } from "react-native";
import { useDeckStore } from "../store/useDeckStore";

export interface AppThemeColors {
  isDark: boolean;
  bg: string;
  surface: string;
  card: string;
  cardElevated: string;
  tile: string;
  tileElevated: string;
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
  accent: string;
  accentStrong: string;
  accentSoft: string;
  success: string;
  successBg: string;
  successBorder: string;
  warning: string;
  warningBg: string;
  warningBorder: string;
  danger: string;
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
  surface: "#06080E",
  card: "#0B0F18",
  cardElevated: "#111827",
  tile: "#090D15",
  tileElevated: "#101725",
  tilePressed: "#162033",
  emptyTile: "#030508",
  border: "#1C2434",
  subtleBorder: "#101622",
  text: "#F8FAFC",
  textSecondary: "#CBD5E1",
  muted: "#64748B",
  inputBg: "#06090F",
  pillBg: "#121824",
  modalBackdrop: "rgba(0,0,0,0.90)",
  accent: "#38BDF8",
  accentStrong: "#0284C7",
  accentSoft: "rgba(56, 189, 248, 0.14)",
  success: "#22C55E",
  successBg: "rgba(34, 197, 94, 0.14)",
  successBorder: "rgba(34, 197, 94, 0.35)",
  warning: "#F59E0B",
  warningBg: "rgba(245, 158, 11, 0.14)",
  warningBorder: "rgba(245, 158, 11, 0.38)",
  danger: "#EF4444",
  dangerBg: "#1E0B0E",
  dangerBorder: "#7F1D1D",
  dangerText: "#FCA5A5",
  adbBg: "#07253B",
  adbBorder: "#0369A1",
  adbText: "#38BDF8",
};

const LIGHT_THEME: AppThemeColors = {
  isDark: false,
  bg: "#F1F5F9",
  surface: "#E2E8F0",
  card: "#FFFFFF",
  cardElevated: "#F8FAFC",
  tile: "#FFFFFF",
  tileElevated: "#F8FAFC",
  tilePressed: "#E2E8F0",
  emptyTile: "#E8EEF5",
  border: "#CBD5E1",
  subtleBorder: "#E2E8F0",
  text: "#0F172A",
  textSecondary: "#334155",
  muted: "#64748B",
  inputBg: "#F8FAFC",
  pillBg: "#E2E8F0",
  modalBackdrop: "rgba(15,23,42,0.68)",
  accent: "#0284C7",
  accentStrong: "#0369A1",
  accentSoft: "rgba(2, 132, 199, 0.12)",
  success: "#16A34A",
  successBg: "rgba(22, 163, 74, 0.12)",
  successBorder: "rgba(22, 163, 74, 0.35)",
  warning: "#D97706",
  warningBg: "rgba(217, 119, 6, 0.12)",
  warningBorder: "rgba(217, 119, 6, 0.35)",
  danger: "#DC2626",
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
