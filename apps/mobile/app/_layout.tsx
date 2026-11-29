import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ApprovalModal } from "../components/modals/ApprovalModal";
import { AlertCenterOverlay } from "../components/AlertCenterOverlay";
import { useAppTheme } from "../hooks/useAppTheme";

export default function RootLayout() {
  const theme = useAppTheme();

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <StatusBar style={theme.isDark ? "light" : "dark"} hidden />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg },
            animation: "fade",
          }}
        />
        <AlertCenterOverlay />
        <ApprovalModal />
      </View>
    </SafeAreaProvider>
  );
}
