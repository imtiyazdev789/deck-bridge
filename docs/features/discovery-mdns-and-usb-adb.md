# Feature: Zero-Config mDNS Discovery & USB/Wireless ADB Tunnel

## 1. Why This Feature Exists
Typing LAN IP addresses and fighting Windows/public-Wi-Fi firewall rules creates friction on first setup. DeckBridge supports two effortless transport modes:
1. **LAN mDNS Zero-Config (`_deckbridge._tcp.local.`):** Mobile automatically sees nearby DeckBridge hosts without manual IP entry.
2. **USB / Wireless ADB Reverse Tunnel (`127.0.0.1:8765`):** Bypasses hotel/office client isolation and Windows Firewall entirely by routing phone `127.0.0.1:8765` straight into desktop `127.0.0.1:8765`.

---

## 2. How It Works

### LAN mDNS Advertisement & Android NSD
1. When `CoreEngine::start_server` runs (`crates/deckbridge-core/src/lib.rs`), `MdnsAdvertiser::start` registers `_deckbridge._tcp.local.` via `mdns-sd` with TXT records (`host`, `port`, `fp`, `proto_v`) and `enable_addr_auto()`.
2. On Android, `apps/mobile/app/pair.tsx` starts `startNsdDiscovery("_deckbridge._tcp.")`.
3. Inside `DeckBridgeNativeModule.kt`:
   * Acquires `WifiManager.MulticastLock("deckbridge-nsd")` (without this, Android Wi-Fi chips silently drop mDNS multicast packets to save power).
   * Registers `NsdManager.DiscoveryListener`, resolves TXT attributes, and emits `onServiceDiscovered` JS events back to React Native.
   * Cleanly releases the `MulticastLock` on `stopNsdDiscovery()` / `OnDestroy`.

### USB / Wireless ADB Reverse Tunnel (`AdbManager`)
1. `AdbManager` (`crates/deckbridge-core/src/discovery/mod.rs`) invokes the `adb` CLI directly (respecting `settings.adb_path_override`).
2. `enable_reverse(port)` runs `adb devices` to confirm an authorized Android device, then executes `adb reverse tcp:<port> tcp:<port>`.
3. `disable_reverse(port)` removes the rule on server stop or user toggle.
4. On Mobile (`deckClient.ts`), setting `useUsbAdb = true` routes both WebSocket and pairing traffic to `127.0.0.1:8765`.

---

## 3. Libraries, APIs & Permissions Used

| Component | Package / OS API | Purpose |
| --- | --- | --- |
| Desktop mDNS | `mdns-sd` (`ServiceDaemon`, `ServiceInfo`) | Cross-platform pure-Rust mDNS responder |
| Android NSD | `android.net.nsd.NsdManager` + `WifiManager.MulticastLock` | Reliable LAN host resolution on Android 10+ |
| ADB Tunnel | `adb reverse tcp:8765 tcp:8765` via `std::process::Command` | Firewalled/isolated Wi-Fi bypass |
| Android Manifest | `CHANGE_WIFI_MULTICAST_STATE` & `INTERNET` (`app.json`) | Required permission for multicast lock |

---

## 4. Key Files

* `crates/deckbridge-core/src/discovery/mod.rs` — `MdnsAdvertiser` & `AdbManager`
* `apps/mobile/modules/deckbridge-native/android/src/main/java/dev/deckbridge/nativebridge/DeckBridgeNativeModule.kt` — Kotlin NSD + `MulticastLock`
* `apps/mobile/modules/deckbridge-native/index.ts` — Typed JS bridge
* `apps/mobile/app/pair.tsx` & `apps/mobile/app/settings.tsx` — Wi-Fi host selector and USB ADB toggle

---

## 5. How to Verify Locally

* **Check desktop mDNS broadcast:** `dns-sd -B _deckbridge._tcp local.` (Windows/macOS) or `avahi-browse -rt _deckbridge._tcp` (Linux).
* **Activate ADB tunnel manually:**
  ```bash
  adb devices -l
  adb reverse tcp:8765 tcp:8765
  adb reverse --list
  ```
