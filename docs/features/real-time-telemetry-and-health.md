# Feature: Lazy Tiered PC Telemetry & Phone Health Sensors

## 1. Why This Feature Exists
Hardware monitoring should never burn desktop CPU or battery when no phone is connected, and high-frequency telemetry (1s CPU/RAM/Net ticks) must never stall React Native UI interactions or overheat a phone docked as a desk screen.

---

## 2. How It Works

### Desktop Telemetry Hub (`crates/deckbridge-core/src/telemetry/mod.rs`)
* **Lazy 0% Idle Design:** `TelemetryHub::spawn_loop` checks `tx.receiver_count() == 0`. Whenever zero phones have open WebSocket sessions, it blocks cleanly on `Notify::notified()` (0% CPU, 0 allocations).
* **Tiered Sampling (When ≥ 1 Phone Connected):**
  * **Fast Tick (1,000 ms) — `ServerMessage::TelemetryFastTick`:**
    * Refreshes CPU global load, average CPU core/package temperature, RAM used/total MB, network RX/TX KB/s throughput deltas, and optional NVIDIA GPU load & VRAM MB (`nvml-wrapper`).
  * **Slow Tick (Every 3rd tick = 3,000 ms) — `ServerMessage::TelemetrySlowTick`:**
    * Refreshes GPU temperature, physical disks (`used_gb` / `total_gb`), and top 5 CPU/RAM processes (`pid`, `name`, `cpu_pct`, `ram_mb`).
* **Mobile Slice Isolation (`apps/mobile/store/useDeckStore.ts`):**
  * Telemetry ticks update `useTelemetryStore` separately from `useDeckStore` (layout/prefs) so only subscribed widgets re-render once per second.

### Mobile Battery, Thermal & Light Guardrails
* **`BatteryHealthModule` (`DeckBridgeNativeModule.kt`):**
  * Reads Android `Intent.ACTION_BATTERY_CHANGED` (`EXTRA_LEVEL`, `EXTRA_SCALE`, `EXTRA_PLUGGED`, `EXTRA_TEMPERATURE`) and Android 10+ (API 29+) `PowerManager.getCurrentThermalStatus()`.
  * `deckClient.ts` polls health periodically and sends `ClientMessage::DeviceHealth` to desktop; if `tempCelsius >= 38` and thermal throttle is enabled, phone dims screen safely.
* **Auto Night-Clock (`app/deck.tsx`):**
  * Subscribes to `expo-sensors` `LightSensor`; if illuminance drops below user threshold (default `12 lux`) for 6 seconds, transitions cleanly to `/night-clock`.
* **Health Alerts (`crates/deckbridge-core/src/server/mod.rs`):**
  * Desktop surfaces charge-cap (`battery_cap_pct`) & thermal notifications via `tauri-plugin-notification`.

---

## 3. Libraries, Crates & Sensors Used

| Layer | Crate / Package / API | Role |
| --- | --- | --- |
| Desktop System Metrics | `sysinfo` (`0.40.x`: `System`, `Disks`, `Networks`, `Components`) | Cross-platform CPU, RAM, disk, net, process sampling |
| NVIDIA GPU Metrics | `nvml-wrapper` (`0.13.x`) | Optional dynamic `nvml.dll` / `libnvidia-ml` GPU load/temp/VRAM |
| Concurrency | `tokio::sync::{broadcast, Notify}` | Zero-CPU pause & fan-out to multiple connected phones |
| Android Sensors | `expo-sensors` (`LightSensor`), `BatteryManager`, `PowerManager` | Ambient lux, battery %, charging, thermal status |
| State Management | `zustand` | Sliced selectors keeping UI at 60 fps |

---

## 4. Key Files

* `crates/deckbridge-core/src/telemetry/mod.rs` — `TelemetryHub` & `TelemetryCollector`
* `crates/deckbridge-core/src/server/mod.rs` — `ClientMessage::DeviceHealth` processing & alerts
* `apps/mobile/modules/deckbridge-native/android/src/main/java/dev/deckbridge/nativebridge/DeckBridgeNativeModule.kt` — `readBatteryHealth()`
* `apps/mobile/services/deckClient.ts` & `apps/mobile/store/useDeckStore.ts`
