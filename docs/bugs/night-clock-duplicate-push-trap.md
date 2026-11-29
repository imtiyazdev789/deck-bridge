# Bug: Black Night Clock Trapped Users & Ignored Screen Taps

## Symptoms
- When leaving the phone in a dim room (ambient light below `nightClockLuxThreshold`) with `autoNightClock` enabled, the mobile app switched to the pure-black Night Clock screen (`app/night-clock.tsx`).
- Tapping anywhere on the black clock screen did not return the user to the main Deck screen, or the black clock immediately re-appeared a few seconds later and stayed dimmed.

## Root Cause
1. In `apps/mobile/app/deck.tsx`, the ambient `LightSensor.addListener` callback remained mounted inside the Expo Router stack while `app/night-clock.tsx` was on top.
2. Once `Date.now() - lowLuxSince >= 6000`, every subsequent 1.5s sensor update called `router.push("/night-clock")` repeatedly without checking whether `/night-clock` was already active or resetting `lowLuxSince`, stacking dozens of `/night-clock` routes on the stack.
3. Subsequent stacked instances read the already-dimmed `0.04` brightness as `previousBrightness`, trapping screen brightness low, and no post-dismiss cooldown stopped an immediate re-trigger on return to `/deck`.
4. `autoNightClock` defaulted to `true` in `apps/mobile/storage/mmkv.ts`.

## Implemented Fix
- Added route visibility tracking (`usePathname() === "/deck"`) in `apps/mobile/app/deck.tsx` so `LightSensor` pauses and resets `lowLuxSince` whenever another route (such as `/night-clock`) is active.
- Switched navigation call from `router.push("/night-clock")` to `router.navigate("/night-clock")` and required an 8-second continuous dim dwell.
- Added `nightClockCooldownUntil` and `dismissNightClock()` to `useHealthStore` (`apps/mobile/store/useDeckStore.ts`): tapping anywhere on `NightClockScreen` grants a 5-minute cooldown before auto-triggering again and safely falls back to `router.replace("/deck")` if `canGoBack()` is false.
- Guarded `previousBrightness` restoration in `apps/mobile/app/night-clock.tsx` (`> 0.12` on entry, minimum `0.2` on exit), added `pointerEvents="none"` on child text containers, improved dimmed legibility (`#71717A` / `#52525B`), and set `DEFAULT_PREFS.autoNightClock = false` in `apps/mobile/storage/mmkv.ts` so ambient auto-blackout is opt-in.

## Verification
- `pnpm typecheck` (`mobile` + `@deckbridge/protocol` + `desktop`) passes.
- Verified APK build & install on connected phone (`app-release.apk`) exits cleanly on single tap without re-triggering.
