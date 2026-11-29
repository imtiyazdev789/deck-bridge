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

const TAP_QUIPS = ["HI FIVE!", "SYNCED!", "WOOHOO!", "LET'S GO!", "SYSTEMS OK"];

export const BridgeMascot = React.memo(
  ({ mood = "live", size = 44, accentColor, onPress, showBubble = false }: BridgeMascotProps) => {
    const [blinking, setBlinking] = useState(false);
    const [happyBurst, setHappyBurst] = useState(false);
    const [quipIdx, setQuipIdx] = useState(0);

    const floatY = useRef(new Animated.Value(0)).current;
    const waveTilt = useRef(new Animated.Value(0)).current;
    const haloScale = useRef(new Animated.Value(0.85)).current;
    const haloOpacity = useRef(new Animated.Value(0.5)).current;
    const tapBounce = useRef(new Animated.Value(1)).current;
    const tapSpin = useRef(new Animated.Value(0)).current;
    const corePulse = useRef(new Animated.Value(0.75)).current;
    const scanSweep = useRef(new Animated.Value(0)).current;
    const sparkRise = useRef(new Animated.Value(0)).current;
    const sparkOpacity = useRef(new Animated.Value(0)).current;
    const sleepDrift = useRef(new Animated.Value(0)).current;
    const bubblePop = useRef(new Animated.Value(1)).current;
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
      }, 3300);
      return () => {
        clearInterval(interval);
        if (timeout) clearTimeout(timeout);
      };
    }, [effectiveMood]);

    useEffect(() => {
      const amplitude =
        effectiveMood === "sleeping" ? 2.0 : effectiveMood === "hot" ? 3.8 : 3.2;
      const duration = effectiveMood === "hot" ? 620 : effectiveMood === "sleeping" ? 2100 : 1200;

      const bob = Animated.loop(
        Animated.sequence([
          Animated.timing(floatY, {
            toValue: -amplitude,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(floatY, {
            toValue: amplitude * 0.55,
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
            duration: effectiveMood === "happy" ? 230 : 1350,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(waveTilt, {
            toValue: -1,
            duration: effectiveMood === "happy" ? 230 : 1350,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );

      const core = Animated.loop(
        Animated.sequence([
          Animated.timing(corePulse, {
            toValue: 1.22,
            duration: effectiveMood === "hot" ? 420 : 950,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(corePulse, {
            toValue: 0.78,
            duration: effectiveMood === "hot" ? 420 : 950,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      );

      const halo = Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(haloScale, {
              toValue: effectiveMood === "scanning" ? 1.48 : 1.28,
              duration: effectiveMood === "scanning" ? 1050 : 1550,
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
              duration: effectiveMood === "scanning" ? 1050 : 1550,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(haloOpacity, {
              toValue: effectiveMood === "sleeping" ? 0.16 : 0.52,
              duration: 100,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );

      bob.start();
      tilt.start();
      core.start();
      halo.start();

      return () => {
        bob.stop();
        tilt.stop();
        core.stop();
        halo.stop();
      };
    }, [effectiveMood, floatY, waveTilt, corePulse, haloScale, haloOpacity]);

    useEffect(() => {
      if (effectiveMood !== "scanning") {
        scanSweep.setValue(0);
        return;
      }
      const sweep = Animated.loop(
        Animated.sequence([
          Animated.timing(scanSweep, {
            toValue: 1,
            duration: 850,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(scanSweep, {
            toValue: -1,
            duration: 850,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
      sweep.start();
      return () => sweep.stop();
    }, [effectiveMood, scanSweep]);

    useEffect(() => {
      if (effectiveMood !== "sleeping") {
        sleepDrift.setValue(0);
        return;
      }
      const drift = Animated.loop(
        Animated.timing(sleepDrift, {
          toValue: 1,
          duration: 2400,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      );
      drift.start();
      return () => drift.stop();
    }, [effectiveMood, sleepDrift]);

    const handlePress = () => {
      if (burstTimer.current) clearTimeout(burstTimer.current);
      setHappyBurst(true);
      setQuipIdx((prev) => (prev + 1) % TAP_QUIPS.length);
      burstTimer.current = setTimeout(() => setHappyBurst(false), 1800);

      tapBounce.setValue(0.76);
      tapSpin.setValue(-1);
      bubblePop.setValue(0.7);
      sparkRise.setValue(0);
      sparkOpacity.setValue(1);

      Animated.parallel([
        Animated.spring(tapBounce, {
          toValue: 1,
          friction: 3.8,
          tension: 140,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(tapSpin, {
            toValue: 1,
            duration: 170,
            useNativeDriver: true,
          }),
          Animated.spring(tapSpin, {
            toValue: 0,
            friction: 5,
            tension: 120,
            useNativeDriver: true,
          }),
        ]),
        Animated.spring(bubblePop, {
          toValue: 1,
          friction: 4,
          tension: 150,
          useNativeDriver: true,
        }),
        Animated.timing(sparkRise, {
          toValue: 1,
          duration: 750,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(sparkOpacity, {
          toValue: 0,
          duration: 750,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();

      onPress?.();
    };

    const baseTiltDeg = waveTilt.interpolate({
      inputRange: [-1, 1],
      outputRange: effectiveMood === "happy" ? ["-9deg", "9deg"] : ["-2.5deg", "2.5deg"],
    });

    const tapWiggleDeg = tapSpin.interpolate({
      inputRange: [-1, 0, 1],
      outputRange: ["-14deg", "0deg", "12deg"],
    });

    const armDeg = waveTilt.interpolate({
      inputRange: [-1, 1],
      outputRange: effectiveMood === "happy" ? ["-28deg", "30deg"] : ["-7deg", "7deg"],
    });

    const scanDotX = scanSweep.interpolate({
      inputRange: [-1, 1],
      outputRange: [-size * 0.14, size * 0.14],
    });

    const sparkLeftY = sparkRise.interpolate({
      inputRange: [0, 1],
      outputRange: [0, -size * 0.45],
    });

    const sparkRightY = sparkRise.interpolate({
      inputRange: [0, 1],
      outputRange: [0, -size * 0.55],
    });

    const sleepZ1Y = sleepDrift.interpolate({
      inputRange: [0, 1],
      outputRange: [0, -size * 0.42],
    });

    const sleepZ1Opacity = sleepDrift.interpolate({
      inputRange: [0, 0.2, 0.85, 1],
      outputRange: [0, 0.9, 0.5, 0],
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

    const bubbleText = happyBurst ? TAP_QUIPS[quipIdx] : MOOD_BUBBLE[effectiveMood];

    const renderEyes = () => {
      if (effectiveMood === "happy") {
        return (
          <>
            <Path
              d="M 27 42 Q 32 34 37 42"
              stroke={eyeColor}
              strokeWidth={3.2}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d="M 43 42 Q 48 34 53 42"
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

    return (
      <Pressable onPress={handlePress} hitSlop={6}>
        <View style={[styles.container, { width: size, height: size }]}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.halo,
              {
                width: size * 0.9,
                height: size * 0.9,
                borderRadius: size * 0.45,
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
              transform: [
                { translateY: floatY },
                { rotate: baseTiltDeg },
                { rotate: tapWiggleDeg },
                { scale: tapBounce },
              ],
            }}
          >
            <Svg width={size} height={size} viewBox="0 0 80 80">
              <Rect x={38} y={9} width={4} height={9} rx={2} fill={glowColor} opacity={0.85} />
              <Circle cx={40} cy={8} r={4.8} fill={glowColor} />
              <Circle cx={38.6} cy={6.8} r={1.6} fill="#FFFFFF" opacity={0.9} />

              <Rect
                x={9}
                y={33}
                width={7}
                height={15}
                rx={3.5}
                fill="#1E293B"
                stroke={glowColor}
                strokeWidth={1.6}
              />
              <Rect
                x={64}
                y={33}
                width={7}
                height={15}
                rx={3.5}
                fill="#1E293B"
                stroke={glowColor}
                strokeWidth={1.6}
              />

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

              <Rect x={20} y={24} width={40} height={28} rx={11} fill="#050912" />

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
            </Svg>

            {/* Pulsing chest crystal core */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.chestCore,
                {
                  top: size * 0.8,
                  width: size * 0.085,
                  height: size * 0.085,
                  borderRadius: size * 0.045,
                  backgroundColor: glowColor,
                  transform: [{ scale: corePulse }],
                },
              ]}
            />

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

          {/* Celebratory sparkle particles on tap */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.spark,
              {
                left: size * 0.1,
                top: size * 0.12,
                backgroundColor: "#4ADE80",
                opacity: sparkOpacity,
                transform: [{ translateY: sparkLeftY }, { scale: bubblePop }],
              },
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.spark,
              {
                right: size * 0.1,
                top: size * 0.08,
                backgroundColor: "#38BDF8",
                opacity: sparkOpacity,
                transform: [{ translateY: sparkRightY }, { scale: bubblePop }],
              },
            ]}
          />

          {/* Floating Zzz particles when sleeping */}
          {effectiveMood === "sleeping" && (
            <Animated.Text
              pointerEvents="none"
              style={[
                styles.sleepZ,
                {
                  right: 0,
                  top: 0,
                  fontSize: Math.max(9, size * 0.2),
                  opacity: sleepZ1Opacity,
                  transform: [{ translateY: sleepZ1Y }],
                },
              ]}
            >
              zZ
            </Animated.Text>
          )}

          {(showBubble || happyBurst) && (
            <Animated.View
              style={[
                styles.bubble,
                {
                  backgroundColor: "#0B1120",
                  borderColor: `${glowColor}88`,
                  transform: [{ scale: bubblePop }],
                },
              ]}
            >
              <Text style={[styles.bubbleText, { color: glowColor }]}>{bubbleText}</Text>
            </Animated.View>
          )}
        </View>
      </Pressable>
    );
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
  chestCore: {
    position: "absolute",
  },
  paw: {
    position: "absolute",
    opacity: 0.9,
  },
  scanBeam: {
    position: "absolute",
    opacity: 0.95,
  },
  spark: {
    position: "absolute",
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sleepZ: {
    position: "absolute",
    color: "#94A3B8",
    fontWeight: "800",
  },
  bubble: {
    position: "absolute",
    top: -11,
    right: -14,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 7,
    borderWidth: 1,
    zIndex: 10,
  },
  bubbleText: {
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
});
