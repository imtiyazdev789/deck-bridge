# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| 2.0.x | Yes |

## Security Model Overview

DeckBridge follows strict local-first isolation principles:
* **Zero Admin HTTP Surface:** Desktop configuration, layout editing, and allowlist management occur exclusively over Tauri IPC inside the native desktop window.
* **Zero Arbitrary Shell Execution:** Mobile clients send only allowlisted `action_id` values and typed parameters; external commands run directly via `std::process::Command::new(exe).args(args)` without shell invocation.
* **Loopback-Only Developer Webhooks:** The optional webhook listener binds strictly to `127.0.0.1` and requires `X-DeckBridge-Secret`.
* **Constant-Time Auth & Rate Limiting:** Pairing PINs expire after 120 seconds (single-use) and `/api/pair` is rate-limited to 5 attempts per 60 seconds per source IP.

See [docs/SECURITY.md](./docs/SECURITY.md) for the complete threat model.

## Reporting a Vulnerability

Please report security vulnerabilities privately via GitHub **Security > Advisories > New draft advisory** rather than opening a public issue. Include reproduction steps, affected platform(s), and impact assessment.
