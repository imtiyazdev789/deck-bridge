# Feature: Zero-Trust Pairing, Host Pinning & Token Authentication

## 1. Why This Feature Exists
DeckBridge runs over a local network where other devices may exist on the same Wi-Fi LAN. Without explicit cryptographic trust and short-lived authentication, any device on the subnet could trigger actions on the host PC or spoof the host.

DeckBridge guarantees:
* No unauthenticated control requests over LAN.
* Single-use time-bounded pairing PINs with IP & global brute-force lockouts.
* Zero raw bearer tokens stored on disk on either desktop or phone.
* Automatic protection against LAN IP hijacking or spoofed desktops via Ed25519 host fingerprint pinning.

---

## 2. How It Works (Step-by-Step)

1. **Host Identity Generation (`HostIdentity`):**
   * On first launch (`apps/desktop/src-tauri/src/storage.rs`), the desktop generates a 32-byte Ed25519 signing seed (`OsRng`) and stores it in the OS credential vault via `keyring` (Windows Credential Manager, macOS Keychain, Linux Secret Service).
   * `host_fp` is computed as the first 16 bytes (hex) of `SHA-256(verifying_key)`.
2. **Pairing Session Startup (`CoreEngine::begin_pairing`):**
   * Generates a 6-digit CSPRNG PIN valid for **120 seconds** (`PAIRING_TTL_SECS = 120`).
   * Formats a QR payload: `deckbridge://pair?host=<LAN_IP>&port=<PORT>&pin=<PIN>&fp=<HOST_FP>`.
3. **Token Exchange (`POST /api/pair`):**
   * Phone validates the target IP with `assertSafeLanTarget` (`packages/protocol`) ensuring RFC1918 LAN or `127.0.0.1` loopback targets.
   * `PairingManager::verify_pin_and_consume` checks IP attempt count (max 5/60s) and global failures per PIN (max 10) using constant-time string comparison (`subtle::ConstantTimeEq`).
   * On match, generates a 32-byte random URL-safe base64 token, derives a random 16-byte salt, computes `SHA-256(salt || token)`, stores only `{ token_salt_hex, token_hash_hex }` in desktop state, and returns the plaintext token once to the phone.
   * Phone stores `{ host, port, hostFp, deviceId, token, useUsbAdb }` encrypted inside Android Keystore (`expo-secure-store`).
4. **WebSocket Authentication (`GET /ws`):**
   * Client opens WS and sends `ClientMessage::AuthHello`.
   * Server enforces a 5-second handshake deadline, verifies the salted hash in constant time, rejects revoked devices with close code `4003`, invalid tokens with `4001`, and checks protocol compatibility.
   * Client asserts `msg.host_fp === expectedHostFp` before trusting `AuthOk`.

---

## 3. Libraries & Crates Used

| Component | Package / Crate / API | Role |
| --- | --- | --- |
| Identity & Keypair | `ed25519-dalek` (`SigningKey`) | Deterministic Ed25519 host identity from seed |
| Token & FP Hashing | `sha2` (`Sha256`), `rand` (`OsRng`), `base64`, `hex` | CSPRNG PIN/tokens, salted SHA-256 storage |
| Timing-Safe Compare | `subtle` (`ConstantTimeEq`) | Prevents timing side channels on PIN/token checks |
| Desktop Secret Vault | `keyring` | Persists Ed25519 seed & webhook secret safely |
| Mobile Secret Vault | `expo-secure-store` | Stores bearer token & pinned `hostFp` in Android Keystore |
| QR Scanning | `expo-camera` (`CameraView`), `qrcode.react` (Desktop) | Instant zero-typing camera QR pairing |

---

## 4. Key Implementation Files

* `crates/deckbridge-core/src/auth/mod.rs` — `HostIdentity`, `PairingManager`, `generate_bearer_token`, `hash_token_salted`, `verify_token_salted`
* `crates/deckbridge-core/src/server/mod.rs` — `/api/pair`, `/ws` auth gate, close codes
* `apps/desktop/src-tauri/src/storage.rs` — `load_or_create_host_identity`
* `apps/mobile/app/pair.tsx` & `apps/mobile/storage/auth.ts` — QR/mDNS/Manual/USB pairing UI and Android Keystore persistence
* `packages/protocol/src/ws-client.ts` — `assertSafeLanTarget`, WS reconnect loop, `AuthHello` handshake

---

## 5. How to Run / Test

* Unit & integration security tests (pairing TTL, rate limit, salted hash, WS close codes `4001`/`4003`):
  ```bash
  cargo test -p deckbridge-core
  ```
