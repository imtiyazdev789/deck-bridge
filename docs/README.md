# DeckBridge Documentation

Welcome to the engineering and product documentation for **DeckBridge** — a free, local-first, open-source platform that turns any spare Android 10+ smartphone into a dedicated touchscreen PC macro deck, live hardware telemetry monitor, and developer workflow companion.

DeckBridge is architected as a **Tauri v2 desktop application with a pure Rust backend** (`axum`, `sysinfo`, `mdns-sd`) paired with an **Expo React Native** mobile client, connected by a single-source-of-truth Rust-to-TypeScript wire protocol (`crates/deckbridge-protocol` via `tauri-specta` and `specta-typescript`).

---

## Document Index

| Document | Purpose | Audience |
| --- | --- | --- |
| [REQUIREMENTS_ANALYSIS.md](./REQUIREMENTS_ANALYSIS.md) | Critical review of the v2.0 specification: architectural strengths, resolved contradictions, protocol gaps, OS caveats, and pre-implementation risks | Maintainers, Architects |
| [PRD.md](./PRD.md) | Product vision, target personas, design principles, performance targets, desktop & mobile UX scope, widget catalog, and release roadmap (v1.0 → v2.0) | Product, Design, Engineering |
| [SRS.md](./SRS.md) | Verified technology stack, functional requirements (`FR-01`–`FR-12`), non-functional requirements, cross-platform OS adapter matrix, and acceptance criteria | Backend, Frontend, Mobile Engineers |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Unified Cargo + pnpm monorepo topology, crate boundaries, Tokio/Axum/Tray lifecycle, lazy telemetry design, native mobile modules, and data-flow diagrams | All Contributors |
| [APIS.md](./APIS.md) | Complete API catalog: LAN REST endpoints, WebSocket frames, `127.0.0.1:8766` developer webhooks, Tauri IPC commands/events, `PlatformAdapter` traits, and mobile native APIs | Full-Stack, Mobile, Integrators |
| [SCREENS.md](./SCREENS.md) | Complete UI screen, modal, system-tray, widget, and navigation specification for both the Desktop app and the Android Mobile app | Frontend, Mobile, UX Designers |
| [PROTOCOL.md](./PROTOCOL.md) | Complete Rust/TypeScript wire contract (`deckbridge-protocol`), HTTP pairing & health endpoints, localhost developer webhook API, WebSocket close codes, and `cargo xtask codegen` workflow | Rust, Desktop UI, Mobile Developers |
| [SECURITY.md](./SECURITY.md) | Threat model, network boundary isolation, pairing cryptography, zero-shell-execution rule, Tauri v2 capabilities ACL, and Android transport/Keystore security | Security Reviewers, Maintainers |
| [LOCAL_DEV_AND_TESTING.md](./LOCAL_DEV_AND_TESTING.md) | Step-by-step instructions to install dependencies, start every service, locate built binaries/APKs, and run tests | All Contributors, QA |
| [CI_CD_AND_RELEASE.md](./CI_CD_AND_RELEASE.md) | PR validation checks, Rust/TS codegen drift enforcement, multi-OS Tauri build matrix, `latest.json` auto-updater signing, SignPath.io, and Android APK release pipeline | DevOps, Release Maintainers |
| [features/](./features/README.md) | Feature-by-feature engineering docs explaining **why**, **how**, libraries/APIs used, and key implementation files | All Engineers |
| [bugs/](./bugs/README.md) | Postmortems & root-cause fix documentation for resolved platform, build, audio, and CI issues | Maintainers, Contributors |

---

## Quick Reading Order

1. Start with **[REQUIREMENTS_ANALYSIS.md](./REQUIREMENTS_ANALYSIS.md)** if you are reviewing the v2.0 specification transition from Node.js CLI to Tauri v2 + Rust.
2. Read **[PRD.md](./PRD.md)** and **[SRS.md](./SRS.md)** for feature scope, constraints, and acceptance criteria.
3. Review **[SCREENS.md](./SCREENS.md)** and **[APIS.md](./APIS.md)** for the full Desktop & Mobile screen inventory and complete API surface catalog.
4. Use **[ARCHITECTURE.md](./ARCHITECTURE.md)** and **[PROTOCOL.md](./PROTOCOL.md)** as the implementation blueprint when scaffolding the monorepo.
5. Consult **[SECURITY.md](./SECURITY.md)** and **[CI_CD_AND_RELEASE.md](./CI_CD_AND_RELEASE.md)** before implementing pairing, OS adapters, or release workflows.
