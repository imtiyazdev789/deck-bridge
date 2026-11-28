import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { ApprovalModal } from "../components/modals/ApprovalModal";
import { useAppTheme } from "../hooks/useAppTheme";

export default function RootLayout() {
  const theme = useAppTheme();

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme.isDark ? "light" : "dark"} hidden />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.bg },
          animation: "fade",
        }}
      />
      <ApprovalModal />
    </View>
  );
}
