# Custom Alert System (Desktop & Mobile)

## Why It Exists
Rather than burying operation errors or silent confirmations inside isolated view banners, DeckBridge provides a unified multi-level alert & toast queue (`success`, `error`, `warning`, `info`) across both the Desktop Studio and Mobile Companion.

## How It Works
1. **Desktop Alert Store & Center (`apps/desktop/src/lib/alerts.ts`, `apps/desktop/src/components/AlertHost.tsx`):**
   - Lightweight `useSyncExternalStore` queue (`alerts.success`, `alerts.error`, `alerts.warning`, `alerts.info`) supporting up to 4 concurrent floating toasts with 1.4s deduplication, hover-to-pause countdown bar, copy-error button, and a sidebar **Alerts** bell popover keeping the latest 30 entries.
   - Wired in `apps/desktop/src/App.tsx` and `ActionsView.tsx` for Server Start/Stop, Pairing events, USB Tunnel toggles, Layout publish/draft errors, Action CRUD/Test results, Webhook Secret copy/rotate, Diagnostics checks, Settings saves, and live backend `error` log events.
2. **Mobile Alert Queue (`apps/mobile/store/useDeckStore.ts`, `apps/mobile/components/AlertCenterOverlay.tsx`):**
   - Global top overlay rendered in `apps/mobile/app/_layout.tsx` (visible across `/deck`, `/pair`, `/settings`, and `/night-clock`) with `pointerEvents="box-none"` so surrounding UI stays interactive.
   - Supports stacked FIFO alerts (up to 3), spring slide-down entrance, level icons (`CheckCircle2`, `AlertCircle`, `AlertTriangle`, `Info`), native-driven countdown stripe, tap-to-dismiss, and automatic alerts in `deckClient.ts`, `pair.tsx`, and `settings.tsx`.

## Source Files
- Desktop: `apps/desktop/src/lib/alerts.ts`, `apps/desktop/src/components/AlertHost.tsx`, `apps/desktop/src/App.tsx`, `apps/desktop/src/views/ActionsView.tsx`, `apps/desktop/src/index.css`
- Mobile: `apps/mobile/store/useDeckStore.ts`, `apps/mobile/components/AlertCenterOverlay.tsx`, `apps/mobile/app/_layout.tsx`, `apps/mobile/services/deckClient.ts`, `apps/mobile/app/{deck,pair,settings}.tsx`
