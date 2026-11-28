# Security Architecture & Threat Model

This document details the security boundaries, cryptographic choices, execution safeguards, Tauri v2 capability restrictions, and mobile transport controls for **DeckBridge v2.0**.

---

## 1. Security Goals & Threat Model

DeckBridge runs with full user privileges on a developer or creator workstation and accepts commands from a mobile device over a local network or USB cable. The primary security risks are:

1. **Unauthorized LAN Control:** Malicious hosts on shared Wi-Fi attempting to pair, spoof a host, or trigger desktop actions.
2. **Command Injection:** A compromised or buggy mobile client passing arbitrary shell commands or path-traversal payloads.
3. **Admin Surface Exposure:** Network attackers modifying deck layouts, adding new executable actions, or reading secrets over HTTP.
4. **Loopback Webhook Abuse (SSRF / Local CSRF):** Untrusted browser tabs or local processes invoking `127.0.0.1:8766` to trigger fake approval prompts or notifications.
5. **Credential Leakage on Disk:** Plaintext bearer tokens or integration secrets leaking from desktop config files or mobile storage.

---

## 2. Network Boundary Isolation

| Surface | Bind Address | Auth Mechanism | Capabilities Allowed |
| --- | --- | --- | --- |
| **Desktop Admin & Studio UI** | **None (Tauri IPC only)** | OS process boundary + Tauri capabilities ACL | Full layout CRUD, action registry, device revocation, settings |
| **Mobile Pairing Endpoint** | `0.0.0.0:<port>` (default `8765`) | Single-use 6-digit PIN (120s TTL) + 5 req/min per-IP rate limit | Pair device only (`POST /api/pair`) |
| **Mobile Sync & Telemetry** | `0.0.0.0:<port>` (`/ws`) | 32-byte random bearer token (salted SHA-256 verified) | Telemetry stream, allowlisted `action_id` invoke, approval tap, device health |
| **USB ADB Mode** | `127.0.0.1:<port>` (tunneled) | Same bearer token auth on `/ws` | Same as Mobile Sync, without touching Wi-Fi/LAN firewall |
| **Dev/AI Webhook Receiver** | **`127.0.0.1:<hook_port>`** (default `8766`) | Mandatory `X-DeckBridge-Secret` header (constant-time compare) | `POST /hook/notify`, `POST /hook/approval` only |

* **CORS & Origin Policy:** `tower-http` CORS is disabled (deny cross-origin browser requests) on both `:8765` and `:8766` so malicious web pages open in a desktop browser cannot submit `fetch()` requests to `http://127.0.0.1:8766/hook/approval` or `http://127.0.0.1:8765/api/pair`.

---

## 3. Pairing & Token Lifecycle

1. **Host Identity Key (`host_fp`):** On first startup, desktop generates an **Ed25519** keypair (`ed25519-dalek`), storing the private key in the OS `keyring` (with Stronghold fallback where no Secret Service exists) and computing `host_fp` as the lowercase hex SHA-256 digest (first 16 bytes) of the public key.
2. **Ephemeral Pairing PIN:**
   * Generated via OS CSPRNG (`rand::rngs::OsRng`) as a 6-digit code.
   * Valid for **120 seconds** or until first successful use (whichever comes first).
   * Compared using `subtle::ConstantTimeEq` to avoid timing side-channels.
   * **Per-IP Rate Limiting:** Token bucket / sliding window limiting `POST /api/pair` to **5 attempts per 60 seconds** per client IP; exceeding triggers `429 Too Many Requests` and cancels the active pairing PIN after 10 cumulative failed attempts across all IPs.
3. **Bearer Token Storage:**
   * Desktop generates a 32-byte random bearer token (`OsRng`), returns it once in `PairResponse`, and stores **only `salt || SHA-256(salt || token)`** alongside `device_id` and `device_name` in `tauri-plugin-store`.
   * Mobile stores the raw token and `host_fp` in **Android Keystore** via `expo-secure-store`.
4. **Revocation:** Revoking a device in View 4 removes its hash entry immediately and terminates active WebSockets matching that `device_id` with close code **`4003` (`DeviceRevoked`)**.

---

## 4. Zero-Shell-Execution & Allowlist Rule

DeckBridge strictly enforces an **Allowlist-Only, Zero-Shell** execution model:

* Mobile clients **cannot** send executable paths, URLs, shell arguments, or arbitrary script content. They send only `{ action_id, params }`.
* Desktop validates `action_id` against user-authored entries in `ActionRegistry`.
* **Direct Spawn Only:** Processes and local scripts execute via `std::process::Command::new(&action.exe).args(&action.args)` — **never** `sh -c`, `bash -c`, `cmd.exe /C`, or `powershell -Command`.
* **URL Validation:** URL Launcher actions verify scheme is strictly `http://` or `https://` before calling `open::that()` (rejecting `file://`, `ms-msdt:`, `javascript:`, etc.).
* **Process Killer Guardrails:** `ActionParams::ProcessKill { pid }` requires:
  1. An enabled `ProcessKiller` capability/action in `ActionRegistry`.
  2. `pid` must not equal `0`, `1`, `4` (`System`), or `std::process::id()` (DeckBridge itself).
  3. Target process must belong to the current user (unless the user explicitly ran DeckBridge elevated) and not match an immutable critical-process deny list (`csrss.exe`, `winlogon.exe`, `systemd`, `launchd`, etc.).

---

## 5. Tauri v2 Least-Privilege Capabilities (`capabilities/default.json`)

The WebView operates under Tauri v2's capability ACL:
* **Remote URLs Blocked:** `tauri.conf.json` permits only bundled local assets (`csp` restricts `default-src 'self'`, `connect-src ipc: http://ipc.localhost`).
* **Minimal Plugin Permissions:** Only explicit commands required by the UI are granted:
  * `core:default`
  * `autostart:allow-enable`, `autostart:allow-disable`, `autostart:allow-is-enabled`
  * `updater:allow-check`, `updater:allow-download-and-install`
  * `notification:default`
  * `clipboard-manager:allow-write-text` (read-text omitted unless strictly needed)
  * Custom `deckbridge` IPC commands generated by `tauri-specta`.
* File-system (`fs:allow-*`) and generic shell (`shell:allow-execute`) plugins are **not exposed** to the frontend WebView at all; all executable launching stays in Rust behind allowlist validation.

---

## 6. Mobile Transport Security (`network_security_config.xml`)

Because LAN IPs (`192.168.x.x`, `10.x.x.x`) lack public CA certificates in v1.0, Android blocks cleartext `http://` / `ws://` by default unless configured. DeckBridge **never** enables global `cleartextTrafficPermitted="true"`. Instead, `apps/mobile/android/app/src/main/res/xml/network_security_config.xml` explicitly restricts cleartext traffic exclusively to loopback and private network scopes (or scoped domain/IP config generated during build) while enforcing strict HTTPS (`cleartextTrafficPermitted="false"`) globally as `<base-config>`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
    </domain-config>
</network-security-config>
```

> [!IMPORTANT]
> Android's `<domain-config>` matches hostnames and literal IPs only — it does **not** support CIDR subnet wildcards like `192.168.0.0/16` in `network_security_config.xml`. Because users connect to arbitrary LAN IPs (e.g. `192.168.1.42` or `10.0.0.15`), v1.0 must either:
> 1. **Use `wss://` (self-signed TLS cert pinned to `fp` in `modules/deckbridge-native` OkHttp `TrustManager`)** so `<base-config cleartextTrafficPermitted="false">` remains untouched for *all* IPs — **strongly recommended as the cleanest long-term fix** — OR
> 2. If cleartext LAN is used in v1.0, validate destination IPs at the application layer in `ws-client.ts` to strictly reject non-RFC1918 / non-link-local / non-loopback targets before connecting (blocking accidental transmission of tokens over public internet IPs).

---

## 7. Vulnerability Disclosure & Audit Checklist

* Root repository includes `SECURITY.md` defining supported versions and private GitHub Security Advisory reporting (`Security > Advisories > New draft`).
* Every release workflow verifies `cargo audit` (or Dependabot alerts) and produces signed SHA-256 checksums (`SHA256SUMS.txt`) alongside Tauri updater `.sig` signatures.
