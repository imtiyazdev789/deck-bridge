import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react-native";
import { useDeckStore, type AppAlertItem } from "../store/useDeckStore";
import { useAppTheme, type AppThemeColors } from "../hooks/useAppTheme";

function AlertBannerCard({
  item,
  theme,
  onDismiss,
}: {
  item: AppAlertItem;
  theme: AppThemeColors;
  onDismiss: () => void;
}) {
  const slideAnim = useRef(new Animated.Value(-24)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const barAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 7,
        tension: 95,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();

    if (item.durationMs > 0) {
      Animated.timing(barAnim, {
        toValue: 0,
        duration: item.durationMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }).start();
    }
  }, [barAnim, fadeAnim, item.durationMs, slideAnim]);

  const accentColor =
    item.level === "error"
      ? theme.danger
      : item.level === "warning"
        ? theme.warning
        : item.level === "success"
          ? theme.success
          : theme.accent;

  const iconNode =
    item.level === "error" ? (
      <AlertCircle size={16} color={accentColor} />
    ) : item.level === "warning" ? (
      <AlertTriangle size={16} color={accentColor} />
    ) : item.level === "success" ? (
      <CheckCircle2 size={16} color={accentColor} />
    ) : (
      <Info size={16} color={accentColor} />
    );

  return (
    <Animated.View
      style={[
        styles.cardWrap,
        {
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <Pressable
        onPress={onDismiss}
        style={[
          styles.card,
          {
            backgroundColor: theme.cardElevated,
            borderColor: `${accentColor}66`,
          },
        ]}
      >
        <View style={[styles.leftStripe, { backgroundColor: accentColor }]} />
        <View style={styles.cardRow}>
          <View style={[styles.iconChip, { backgroundColor: `${accentColor}1E` }]}>
            {iconNode}
          </View>
          <View style={styles.textCol}>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            {item.body.length > 0 && (
              <Text style={[styles.body, { color: theme.textSecondary }]} numberOfLines={2}>
                {item.body}
              </Text>
            )}
          </View>
          <X size={14} color={theme.muted} />
        </View>
        {item.durationMs > 0 && (
          <View style={[styles.timerTrack, { backgroundColor: theme.pillBg }]}>
            <Animated.View
              style={[
                styles.timerFill,
                {
                  backgroundColor: accentColor,
                  transform: [{ scaleX: barAnim }],
                },
              ]}
            />
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function AlertCenterOverlay() {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const alerts = useDeckStore((s) => s.alerts);
  const dismissAlert = useDeckStore((s) => s.dismissAlert);

  if (alerts.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.overlay,
        {
          top: Math.max(10, insets.top + 8),
          left: Math.max(12, insets.left + 12),
          right: Math.max(12, insets.right + 12),
        },
      ]}
    >
      {alerts.map((item) => (
        <AlertBannerCard
          key={item.id}
          item={item}
          theme={theme}
          onDismiss={() => dismissAlert(item.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    zIndex: 90,
    alignItems: "center",
    gap: 8,
  },
  cardWrap: {
    width: "100%",
    maxWidth: 460,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
    elevation: 10,
  },
  leftStripe: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    paddingLeft: 14,
  },
  iconChip: {
    width: 28,
    height: 28,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  textCol: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontSize: 12.5,
    fontWeight: "800",
  },
  body: {
    fontSize: 11,
    fontWeight: "500",
  },
  timerTrack: {
    height: 2.5,
    width: "100%",
  },
  timerFill: {
    height: "100%",
    width: "100%",
  },
});
