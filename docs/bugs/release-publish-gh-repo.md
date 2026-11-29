# Bug: `publish-release` Job Failed With `not a git repository: .git`

## 1. Symptoms

`create-release`, all three `publish-desktop` matrix jobs (`ubuntu-24.04`, `windows-latest`, `macos-latest`), and `build-android-apk` all succeeded, but `publish-release` failed in 8s inside `Generate SHA256SUMS and publish release publicly`:

```text
Run TAG="v2.0.5"
failed to run git: fatal: not a git repository (or any of the parent directories): .git
Error: Process completed with exit code 1.
```

---

## 2. Root Cause

`publish-release` ran `gh release download` / `gh release upload` / `gh release edit` on a fresh `ubuntu-24.04` job without `actions/checkout@v4` and without setting `GH_REPO`. Without either a `.git` directory or `GH_REPO` / `--repo`, GitHub CLI invokes `git` to detect the target repository and aborts.

---

## 3. Fix

Updated `publish-release` in [`.github/workflows/release.yml`](../../.github/workflows/release.yml):
- Added `- uses: actions/checkout@v4`.
- Set `GH_REPO: ${{ github.repository }}` alongside `GH_TOKEN`.
- Cleared/recreated `release-assets` and added `--clobber` to `gh release download` for idempotent re-runs.
