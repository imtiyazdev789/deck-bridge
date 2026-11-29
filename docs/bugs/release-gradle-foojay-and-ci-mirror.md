# Bug: GitHub Release Android `foojay-resolver-convention:1.0.0` Resolution Failure

## 1. Symptoms

After fixing the Android SDK package list (`platforms;android-37.0`), `publish-desktop` (`ubuntu-24.04`, `windows-latest`, `macos-latest`) and `Prebuild Android project` succeeded, but `build-android-apk` failed inside `./gradlew assembleRelease` on `ubuntu-24.04`:

```text
* Where:
Settings file '/home/runner/work/deck-bridge/deck-bridge/node_modules/@react-native/gradle-plugin/settings.gradle.kts' line: 16

* What went wrong:
Plugin [id: 'org.gradle.toolchains.foojay-resolver-convention', version: '1.0.0'] was not found in any of the following sources:
- Gradle Core Plugins (plugin is not in 'org.gradle' namespace)
- Included Builds (No included builds contain this plugin)
- Plugin Repositories (could not resolve plugin artifact 'org.gradle.toolchains.foojay-resolver-convention:org.gradle.toolchains.foojay-resolver-convention.gradle.plugin:1.0.0')
  Searched in the following repositories:
    MavenRepo
    Google
    Gradle Central Plugin Repository
```

---

## 2. Root Cause (What & Why)

1. **Repository Order & Cold CI Lookups in `@react-native/gradle-plugin`:**
   `node_modules/@react-native/gradle-plugin/settings.gradle.kts` declares `mavenCentral()`, `google()`, then `gradlePluginPortal()` (while `foojay-resolver-convention:1.0.0` only exists on Gradle Plugin Portal, which serves `plugins.gradle.org` redirects via Cloudflare + Heroku to `plugins-artifacts.gradle.org`).
2. **Missing Gradle Cache, IPv4 Preference, Mirror, and Retry on `ubuntu-24.04`:**
   `build-android-apk` previously ran `./gradlew assembleRelease` directly with:
   - No `gradle/actions/setup-gradle@v4` caching, forcing cold plugin lookups on every tag build.
   - No `-Djava.net.preferIPv4Stack=true` or HTTP timeouts for `ubuntu-24.04` runners hitting `plugins.gradle.org` / `repo.maven.apache.org`.
   - No Google Maven Central mirror (`https://maven-central.storage-download.googleapis.com/maven2/`) ahead of `repo.maven.apache.org`, leaving shared GitHub runner IPs exposed to transient rate limits (`429`/`403`) or CDN hiccups, with no retries and no `--stacktrace` diagnostics.
3. **Missing Explicit CMake SDK Component & Re-run Cleanup Guard:**
   `sdkmanager` did not explicitly list `cmake;3.22.1` alongside `ndk;27.1.12297006`, and `publish-release` did not delete an existing `SHA256SUMS.txt` before recomputing checksums on job re-runs.

---

## 3. How It Was Fixed

1. **Added `.github/gradle/ci-init.gradle`:** Uses `gradle.beforeSettings` and `gradle.projectsLoaded` so `gradlePluginPortal()` and Google's Maven Central mirror (`https://maven-central.storage-download.googleapis.com/maven2/`) sit ahead of `mavenCentral()` for root builds and included builds (`@react-native/gradle-plugin`).
2. **Hardened `build-android-apk` in `.github/workflows/release.yml`:**
   - Added `gradle/actions/setup-gradle@v4` to cache `~/.gradle/caches` and `~/.gradle/wrapper`.
   - Added `"cmake;3.22.1"` explicitly to the `sdkmanager` package list.
   - Passed `GRADLE_OPTS` (`-Djava.net.preferIPv4Stack=true` + 60s HTTP connection/socket timeouts) and `--no-daemon --stacktrace --init-script "${GITHUB_WORKSPACE}/.github/gradle/ci-init.gradle"` with a 3-attempt retry loop (`15s` backoff).
3. **Hardened `publish-release` Checksums:** Added `rm -f release-assets/SHA256SUMS.txt` prior to generating `SHA256SUMS.txt` so workflow re-runs stay idempotent.

---

## 4. Verification Before Commit

- Ran `npx expo prebuild --platform android --clean` + `.\gradlew assembleRelease --stacktrace` (all 4 ABIs, R8/ProGuard enabled) — produced `app-release.apk` (`136,550,839` bytes).
- Tested `.github/gradle/ci-init.gradle` with an isolated clean `GRADLE_USER_HOME` and `GRADLE_OPTS="-Djava.net.preferIPv4Stack=true ..."` — `.\gradlew help --no-daemon --stacktrace --init-script` succeeded cleanly.
- Ran `cargo fmt --all -- --check`, `cargo clippy -p deckbridge-protocol -p deckbridge-core -p xtask --all-targets -- -D warnings`, `cargo test -p deckbridge-protocol -p deckbridge-core` (13/13 passed), `cargo xtask codegen --check`, `pnpm typecheck`, and `pnpm --filter desktop tauri build --bundles msi`.
