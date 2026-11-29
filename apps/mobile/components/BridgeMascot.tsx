import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

export type MascotMood = "live" | "happy" | "scanning" | "hot" | "muted" | "sleeping";

interface BridgeMascotProps {
  mood?: MascotMood;
  size?: number;
  accentColor?: string;
  onPress?: () => void;
  showBubble?: boolean;
}

const MOOD_COLORS: Record<MascotMood, string> = {
  live: "#38BDF8",
  happy: "#22C55E",
  scanning: "#38BDF8",
  hot: "#F59E0B",
  muted: "#EF4444",
  sleeping: "#64748B",
};

const MOOD_BUBBLE: Record<MascotMood, string> = {
  live: "READY",
  happy: "NICE!",
  scanning: "SCAN",
  hot: "WARM",
  muted: "MUTED",
  sleeping: "zZz",
};

export const BridgeMascot = React.memo(
  ({ mood = "live", size = 44, accentColor, onPress, showBubble = false }: BridgeMascotProps) => {
    const [blinking, setBlinking] = useState(false);
    const [happyBurst, setHappyBurst] = useState(false);

    const floatY = useRef(new Animated.Value(0)).current;
    const waveTilt = useRef(new Animated.Value(0)).current;
    const haloScale = useRef(new Animated.Value(0.85)).current;
    const haloOpacity = useRef(new Animated.Value(0.5)).current;
    const tapBounce = useRef(new Animated.Value(1)).current;
    const scanSweep = useRef(new Animated.Value(0)).current;
    const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const effectiveMood: MascotMood = happyBurst ? "happy" : mood;
    const glowColor = accentColor ?? MOOD_COLORS[effectiveMood];

    useEffect(() => {
      return () => {
        if (burstTimer.current) clearTimeout(burstTimer.current);
      };
    }, []);

    useEffect(() => {
      if (effectiveMood === "sleeping") {
        setBlinking(false);
        return;
      }
      let timeout: ReturnType<typeof setTimeout> | null = null;
      const interval = setInterval(() => {
        setBlinking(true);
        timeout = setTimeout(() => setBlinking(false), 140);
      }, 3400);
      return () => {
        clearInterval(interval);
        if (timeout) clearTimeout(timeout);
      };
    }, [effectiveMood]);

    useEffect(() => {
      const amplitude =
        effectiveMood === "sleeping" ? 1.8 : effectiveMood === "hot" ? 3.5 : 3;
      const duration = effectiveMood === "hot" ? 650 : effectiveMood === "sleeping" ? 2000 : 1250;

      const bob = Animated.loop(
        Animated.sequence([
          Animated.timing(floatY, {
            toValue: -amplitude,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(floatY, {
            toValue: amplitude * 0.5,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );

      const tilt = Animated.loop(
        Animated.sequence([
          Animated.timing(waveTilt, {
            toValue: 1,
            duration: effectiveMood === "happy" ? 260 : 1400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(waveTilt, {
            toValue: -1,
            duration: effectiveMood === "happy" ? 260 : 1400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );

      const halo = Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(haloScale, {
              toValue: effectiveMood === "scanning" ? 1.45 : 1.25,
              duration: effectiveMood === "scanning" ? 1100 : 1600,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(haloScale, {
              toValue: 0.85,
              duration: 100,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(haloOpacity, {
              toValue: 0,
              duration: effectiveMood === "scanning" ? 1100 : 1600,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(haloOpacity, {
              toValue: effectiveMood === "sleeping" ? 0.15 : 0.48,
              duration: 100,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );

      bob.start();
      tilt.start();
      halo.start();

      return () => {
        bob.stop();
        tilt.stop();
        halo.stop();
      };
    }, [effectiveMood, floatY, waveTilt, haloScale, haloOpacity]);

    useEffect(() => {
      if (effectiveMood !== "scanning") {
        scanSweep.setValue(0);
        return;
      }
      const sweep = Animated.loop(
        Animated.sequence([
          Animated.timing(scanSweep, {
            toValue: 1,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(scanSweep, {
            toValue: -1,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
      sweep.start();
      return () => sweep.stop();
    }, [effectiveMood, scanSweep]);

    const handlePress = () => {
      if (burstTimer.current) clearTimeout(burstTimer.current);
      setHappyBurst(true);
      burstTimer.current = setTimeout(() => setHappyBurst(false), 1600);

      tapBounce.setValue(0.82);
      Animated.spring(tapBounce, {
        toValue: 1,
        friction: 4,
        tension: 120,
        useNativeDriver: true,
      }).start();

      onPress?.();
    };

    const tiltDeg = waveTilt.interpolate({
      inputRange: [-1, 1],
      outputRange: effectiveMood === "happy" ? ["-8deg", "8deg"] : ["-2.5deg", "2.5deg"],
    });

    const armDeg = waveTilt.interpolate({
      inputRange: [-1, 1],
      outputRange: effectiveMood === "happy" ? ["-22deg", "24deg"] : ["-6deg", "6deg"],
    });

    const scanDotX = scanSweep.interpolate({
      inputRange: [-1, 1],
      outputRange: [-size * 0.14, size * 0.14],
    });

    const eyeColor =
      effectiveMood === "hot"
        ? "#FBBF24"
        : effectiveMood === "muted"
          ? "#F87171"
          : effectiveMood === "happy"
            ? "#4ADE80"
            : effectiveMood === "sleeping"
              ? "#64748B"
              : "#38BDF8";

    const renderEyes = () => {
      if (effectiveMood === "happy") {
        return (
          <>
            <Path
              d="M 27 42 Q 32 35 37 42"
              stroke={eyeColor}
              strokeWidth={3.2}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d="M 43 42 Q 48 35 53 42"
              stroke={eyeColor}
              strokeWidth={3.2}
              strokeLinecap="round"
              fill="none"
            />
          </>
        );
      }
      if (effectiveMood === "hot") {
        return (
          <>
            <Path
              d="M 27 37 L 36 41 L 27 44"
              stroke={eyeColor}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <Path
              d="M 53 37 L 44 41 L 53 44"
              stroke={eyeColor}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </>
        );
      }
      if (effectiveMood === "sleeping" || blinking) {
        return (
          <>
            <Rect x={26} y={40} width={10} height={2.8} rx={1.4} fill={eyeColor} />
            <Rect x={44} y={40} width={10} height={2.8} rx={1.4} fill={eyeColor} />
          </>
        );
      }
      return (
        <>
          <Rect x={27} y={35} width={8} height={11} rx={4} fill={eyeColor} />
          <Rect x={45} y={35} width={8} height={11} rx={4} fill={eyeColor} />
          <Circle cx={29.5} cy={38} r={1.6} fill="#FFFFFF" opacity={0.85} />
          <Circle cx={47.5} cy={38} r={1.6} fill="#FFFFFF" opacity={0.85} />
        </>
      );
    };

    const content = (
      <View style={[styles.container, { width: size, height: size }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.halo,
            {
              width: size * 0.88,
              height: size * 0.88,
              borderRadius: size * 0.44,
              borderColor: glowColor,
              opacity: haloOpacity,
              transform: [{ scale: haloScale }],
            },
          ]}
        />

        <Animated.View
          style={{
            width: size,
            height: size,
            alignItems: "center",
            justifyContent: "center",
            transform: [{ translateY: floatY }, { rotate: tiltDeg }, { scale: tapBounce }],
          }}
        >
          <Svg width={size} height={size} viewBox="0 0 80 80">
            {/* Antenna stem & orb */}
            <Rect x={38} y={9} width={4} height={9} rx={2} fill={glowColor} opacity={0.85} />
            <Circle cx={40} cy={8} r={4.8} fill={glowColor} />
            <Circle cx={38.6} cy={6.8} r={1.6} fill="#FFFFFF" opacity={0.9} />

            {/* Ear pods */}
            <Rect x={9} y={33} width={7} height={15} rx={3.5} fill="#1E293B" stroke={glowColor} strokeWidth={1.6} />
            <Rect x={64} y={33} width={7} height={15} rx={3.5} fill="#1E293B" stroke={glowColor} strokeWidth={1.6} />

            {/* Head chassis */}
            <Rect
              x={15}
              y={18}
              width={50}
              height={40}
              rx={16}
              fill="#0F172A"
              stroke={glowColor}
              strokeWidth={2.4}
            />

            {/* Glossy glass visor */}
            <Rect x={20} y={24} width={40} height={28} rx={11} fill="#050912" />

            {/* Mouth indicator */}
            {effectiveMood === "happy" ? (
              <Path
                d="M 35 48 Q 40 52 45 48"
                stroke={eyeColor}
                strokeWidth={2.2}
                strokeLinecap="round"
                fill="none"
              />
            ) : effectiveMood === "muted" ? (
              <Path
                d="M 35 48 L 45 48"
                stroke="#F87171"
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            ) : null}

            {renderEyes()}

            {/* Floating cyber torso pod */}
            <Rect
              x={27}
              y={60}
              width={26}
              height={13}
              rx={6.5}
              fill="#0F172A"
              stroke="#334155"
              strokeWidth={1.6}
            />
            <Circle cx={40} cy={66.5} r={3} fill={glowColor} />
          </Svg>

          {/* Animated floating left & right paws */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.paw,
              {
                left: size * 0.14,
                bottom: size * 0.09,
                width: size * 0.11,
                height: size * 0.11,
                borderRadius: size * 0.06,
                backgroundColor: glowColor,
                transform: [{ rotate: armDeg }],
              },
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.paw,
              {
                right: size * 0.14,
                bottom: size * 0.09,
                width: size * 0.11,
                height: size * 0.11,
                borderRadius: size * 0.06,
                backgroundColor: glowColor,
                transform: [{ rotate: armDeg }],
              },
            ]}
          />

          {/* Scanning visor beam dot */}
          {effectiveMood === "scanning" && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.scanBeam,
                {
                  top: size * 0.56,
                  width: size * 0.1,
                  height: size * 0.045,
                  borderRadius: 4,
                  backgroundColor: "#38BDF8",
                  transform: [{ translateX: scanDotX }],
                },
              ]}
            />
          )}
        </Animated.View>

        {showBubble && (
          <View
            style={[
              styles.bubble,
              { backgroundColor: "#0B1120", borderColor: `${glowColor}88` },
            ]}
          >
            <Text style={[styles.bubbleText, { color: glowColor }]}>
              {MOOD_BUBBLE[effectiveMood]}
            </Text>
          </View>
        )}
      </View>
    );

    if (onPress) {
      return (
        <Pressable onPress={handlePress} hitSlop={6}>
          {content}
        </Pressable>
      );
    }

    return <Pressable onPress={handlePress}>{content}</Pressable>;
  },
);

const styles = StyleSheet.create({
  container: {
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  halo: {
    position: "absolute",
    borderWidth: 1.5,
  },
  paw: {
    position: "absolute",
    opacity: 0.9,
  },
  scanBeam: {
    position: "absolute",
    opacity: 0.95,
  },
  bubble: {
    position: "absolute",
    top: -10,
    right: -12,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 7,
    borderWidth: 1,
  },
  bubbleText: {
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
});
