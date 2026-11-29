# Feature: Mobile OLED Deck, Interactive Sliders, Clocks & BridgeBot Animations

## 1. Why This Feature Exists
An always-on desktop companion sitting beneath a monitor should feel responsive, alive, and effortless to glance at or adjust by touch—without blinding OLED screen glare at night or accidental page swipes while sliding volume.

---

## 2. Implemented Capabilities & How Each Works

### A. Animated Reactive Character (`BridgeMascot.tsx`)
* **Where Used:**
  * **Main Deck HUD & Companion/Clock Modal (`app/deck.tsx`):** Sits live in the HUD cluster (tappable to bounce/celebrate and open the Desk Clock & Companion modal) and appears full-size in the waiting-for-layout empty state.
  * **Pairing Screen (`app/pair.tsx`):** Scans with oscillating visor dot & pulsing radar rings while discovering LAN hosts.
  * **App Launch Splash (`app/index.tsx`):** Springs and fades in at boot.
  * **Grid Widget (`companion_bot`):** Placeable directly anywhere on any Deck page from Deck Studio.
* **Live Reactive Moods:** Automatically reflects PC state:
  * `live`: Floating idle animation, periodic eye blink (`140ms`), glowing cyan visor
  * `happy`: Celebratory `^ ^` eyes, spring hop, arm wave (on tap or action success toast)
  * `hot`: Amber visor & rapid float when PC CPU ≥ 80% or GPU ≥ 85%
  * `muted`: Crimson/calm state when Mic Mute toggle is active
  * `scanning`: Radar ring pulse + sweeping visor scan dot
  * `sleeping`: Closed `- -` eyes + `"zZz"` bubble when disconnected
* **Why Native `Animated` + `react-native-svg`:** Animating wrapper `Animated.View` transforms (`translateY`, `rotate`, `scale`, `opacity`) with `useNativeDriver: true` guarantees smooth 60 fps animation under RN 0.88 Fabric without native driver property crashes.

### B. Main Clock Widget, Upgraded Clock Tile & OLED Night Clock
* **Main HUD Clock Pill (`MainClockPill` in `ClockWidget.tsx`):** Always visible in Main's top HUD (`AnalogClockDial` 20px live SVG clock with hour/minute/second hands + digital time + date).
* **Desk Clock & Companion Showcase (`DeskClockModal`):** Tapping Main's clock pill or BridgeBot opens a large `104px` live Analog + Digital (`12H`/`24H`) showcase alongside live CPU/RAM pills, animated `BridgeMascot`, and a 1-tap jump to OLED Night Clock.
* **Grid Clocks (`clock_badge`, `analog_clock`, `stopwatch_timer`, `pomodoro_timer`):** Live ticking SVG analog dials, precision tenth-second stopwatch, and focus timer.
* **OLED Night Clock (`app/night-clock.tsx`):** Pure `#000000` black low-brightness night display with randomized `60s` pixel shifting to prevent OLED burn-in.

### C. Smooth Slide-to-Control Touch Sliders (`TouchSlider` in `TileRenderer.tsx`)
* **Where Used:**
  1. **`volume_slider`:** Slide finger horizontally anywhere along the bar to set PC master volume `0–100%` (throttled `85ms` WebSocket `system.volume_set` updates during drag + exact commit on release, plus 1-tap mute & `-`/`+` nudge buttons).
  2. **`brightness_slider`:** Slide to smoothly adjust Android phone brightness `2–100%` in real time via `expo-brightness` + `20%` / `55%` / `100%` quick presets.
  3. **`pomodoro_timer` (paused):** Slide `5–60 min` duration before starting the countdown.
* **Gesture Conflict Solution:** `TouchSlider` sets `onPanResponderTerminationRequest: () => false` so horizontal dragging never gets stolen by `deck.tsx`'s horizontal page `ScrollView`, and uses `measureInWindow` + global `evt.nativeEvent.pageX` to prevent thumb coordinate jitter on Android.

---

## 3. Libraries & Packages Used

| Feature | Package | Purpose |
| --- | --- | --- |
| Vector Gauges, Clock & Character | `react-native-svg` | Crisp `RadialGauge`, `AnalogClockDial`, and `BridgeMascot` vector shapes |
| Touch Sliders & Springs | `react-native` (`PanResponder`, `Animated`, `Easing`) | 60 fps native spring feedback & zero-jitter horizontal sliding |
| Icons | `lucide-react-native` | Consistent crisp vector UI icons |
| Synchronous Cache | `react-native-mmkv` | Instant offline cached deck & prefs rendering on startup |
| Brightness & Sensors | `expo-brightness`, `expo-keep-awake`, `expo-screen-orientation`, `expo-haptics` | Live phone dimmer, wake lock, landscape/portrait lock, tactile feedback |

---

## 4. Key Files

* `apps/mobile/components/BridgeMascot.tsx` — Animated cyber companion character
* `apps/mobile/components/ClockWidget.tsx` — `AnalogClockDial`, `MainClockPill`, `DeskClockModal`
* `apps/mobile/components/widgets/TileRenderer.tsx` — `TouchSlider` + all 18 `WidgetKind` tile renderers
* `apps/mobile/app/deck.tsx` — Main deck pager, HUD clock/character, toast banner, volume-key paging
* `apps/mobile/app/night-clock.tsx` — Pure OLED anti-burn-in night clock
* `apps/mobile/hooks/useAppTheme.ts` — OLED dark & crisp light theme tokens
