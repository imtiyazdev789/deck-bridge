# Bug: GitHub Actions Clippy, `rustfmt` & React Native `0.88.1` Typecheck Failures

## 1. Symptoms

GitHub Actions CI failed across three checks after pushing cross-platform and mobile redesign updates:

1. **Linux Clippy (`rust-core-and-codegen`):**
   ```text
   error: this `if` statement can be collapsed
     --> crates/deckbridge-core/src/adapters/linux.rs:46:13
   ```
2. **Rust Formatting (`cargo fmt --all -- --check`):**
   ```text
   Diff in .../crates/deckbridge-core/src/adapters/windows.rs:188:
   -        with_endpoint_volume(eRender, |vol| {
   -            unsafe { vol.SetMasterVolumeLevelScalar(scalar, std::ptr::null()) }
   +        with_endpoint_volume(eRender, |vol| unsafe {
   ```
3. **Mobile Typecheck (`pnpm --filter mobile typecheck`):**
   ```text
   Error: app/deck.tsx(133,22): error TS2339: Property 'scrollTo' does not exist on type '((props: Omit<ScrollViewProps, "ref"> & ...) => ReactNode) & ...'
   Error: app/pair.tsx(559,19): error TS2551: Property 'absoluteFillObject' does not exist on type '...StyleSheetExports'. Did you mean 'absoluteFill'?
   ```
   *(And similarly `useRef<View | null>` missing `measureInWindow` in `TileRenderer.tsx` under RN 0.88).*

---

## 2. Root Cause (What & Why)

1. **Nested `if let` in Platform-Gated Code (`adapters/linux.rs`):**
   `crates/deckbridge-core/src/adapters/mod.rs` compiles `linux.rs` only on `target_os = "linux"`, so local Windows `cargo clippy` did not lint `linux.rs`. Newer Rust (`1.88+`, Edition 2024) triggers `clippy::collapsible_if` under `-D warnings` when nested `if let` statements can be chained with `&&`.
2. **Unformatted Closures in `windows.rs`:**
   Manual multi-line `|vol| { unsafe { ... } }` blocks differed from canonical `rustfmt` output (`|vol| unsafe { ... }`), caught on CI's `cargo fmt --all -- --check`.
3. **React Native `0.88.1` Generated Type Definitions (`types_generated`):**
   React Native `0.88.1` exports `ScrollView` and `View` as typed function components (`(props) => ReactNode`) rather than class component instances, and removed `StyleSheet.absoluteFillObject` in favor of `StyleSheet.absoluteFill` directly (`Readonly<{ position: "absolute"; left: 0; right: 0; top: 0; bottom: 0 }>`). Using `useRef<ScrollView>` or `useRef<View>` therefore binds the ref to the functional wrapper type instead of the native element/instance handle (`ScrollViewInstance` / `ReactNativeElement`).

---

## 3. Why We Chose This Fix

* Using React 19's `ComponentRef<typeof ScrollView>` and `ComponentRef<typeof View>` extracts the exact imperative instance interface (`scrollTo`, `measureInWindow`) directly from RN's `ref` prop without brittle `any` casts or `@ts-ignore`.
* Using `StyleSheet.absoluteFill` matches `StyleSheetExports.d.ts` natively with zero runtime object allocations.
* Chaining `if let Ok(...) = ... && let Some(...) = ...` satisfies Rust 2024 / Clippy while remaining concise.

---

## 4. How It Was Fixed

1. **`crates/deckbridge-core/src/adapters/linux.rs`:**
   Collapsed the nested `if let` inside `step_volume` into a single `&&`-chained `if let`.
2. **`crates/deckbridge-core/src/adapters/windows.rs`:**
   Ran `cargo fmt --all` and verified clean formatting via `cargo fmt --all -- --check`.
3. **`apps/mobile/app/deck.tsx` & `apps/mobile/components/widgets/TileRenderer.tsx`:**
   Changed `useRef<ScrollView | null>` → `useRef<ComponentRef<typeof ScrollView> | null>` and `useRef<View | null>` → `useRef<ComponentRef<typeof View> | null>`.
4. **`apps/mobile/app/pair.tsx`:**
   Replaced `...StyleSheet.absoluteFillObject` with `...StyleSheet.absoluteFill`.

---

## 5. Verification

* Ran full local CI parity check:
  * `pnpm typecheck` (`@deckbridge/protocol`, `desktop`, `mobile`) — **0 errors**
  * `pnpm --filter desktop build` (`tsc --noEmit && vite build`) — **passed**
  * `cargo fmt --all -- --check` — **passed**
  * `cargo xtask codegen --check` — **passed**
  * `cargo clippy -p deckbridge-protocol -p deckbridge-core -p xtask --all-targets -- -D warnings` — **passed**
  * `cargo test -p deckbridge-protocol -p deckbridge-core` — **passed**
