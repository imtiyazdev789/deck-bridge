# OBS Studio & Docker Container Controls (Phase 4)

## Why It Exists
Streamers, educators, and backend developers want quick glanceable status and 1-tap controls for **OBS Studio** scenes/recording/streaming and **local Docker containers** without Alt-Tabbing out of fullscreen presentations or editors.

## How It Works
1. **OBS Studio WebSocket Client (`crates/deckbridge-core/src/obs.rs`):**
   - Connects directly to `ws://127.0.0.1:<obs_ws_port>` (default `4455`) using `tokio-tungstenite` (`OBS WebSocket v5`), performing a fast `25 ms` TCP localhost preflight check so offline polling incurs near-zero overhead.
   - Implements official OBS v5 challenge/salt SHA-256 authentication (`compute_obs_auth`), reading `GetSceneList`, `GetStreamStatus`, and `GetRecordStatus` every slow telemetry tick (3s) when enabled and connected.
   - Executes `SetCurrentProgramScene`, `ToggleStream`, and `ToggleRecord` commands from mobile via allowlisted `system.obs_control` (`ActionKind::ObsControl`).
2. **Docker CLI Monitor & Control (`crates/deckbridge-core/src/docker.rs`):**
   - Polls `docker ps -a --format "{{json .}}"` cleanly (no shell wrapper, cached 60s backoff if Docker CLI is absent) when enabled in Desktop **Settings** and subscribed on mobile.
   - Executes validated `start`, `stop`, and `restart` actions (`ActionKind::DockerControl`, `system.docker_control`), validating container IDs before invocation.

## Source Files
- Protocol & Settings: `crates/deckbridge-protocol/src/lib.rs`, `packages/protocol/src/generated.ts`, `apps/desktop/src/lib/bindings.ts`
- Core Integrations: `crates/deckbridge-core/src/{obs.rs,docker.rs,actions/mod.rs,telemetry/mod.rs}`
- Desktop UI: `apps/desktop/src/views/{StudioView.tsx,SettingsView.tsx}`
- Mobile UI: `apps/mobile/store/useDeckStore.ts`, `apps/mobile/components/widgets/TileRenderer.tsx`
