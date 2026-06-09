# Building & Releasing — Code Craft SEO Suite

Everything you need to rebuild the app and ship installers for **Windows and macOS**.

## Prerequisites (one-time)

**All platforms:** Node 18+ and npm.

**Windows** (to build the `.exe` / `.msi` locally) — exactly what was installed on this machine:
```powershell
winget install --id Rustlang.Rustup -e --accept-package-agreements --accept-source-agreements
winget install --id Microsoft.VisualStudio.2022.BuildTools -e --accept-package-agreements --accept-source-agreements `
  --override "--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```
WebView2 runtime is preinstalled on Windows 11.

**macOS** (to build the `.dmg` locally):
```bash
curl https://sh.rustup.rs -sSf | sh        # Rust
xcode-select --install                      # Apple build tools
```

> **PATH gotcha:** the Tauri CLI shells out to `cargo`, so `~/.cargo/bin`
> (`%USERPROFILE%\.cargo\bin` on Windows) must be on PATH. In a fresh Windows shell:
> ```powershell
> $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
> ```

## Install deps
```bash
npm install
```

## Run
- **Web preview (no Rust needed):** `npm run dev` → http://localhost:1420 — native-only features fall back to sample data.
- **Native dev app:** `npm run tauri dev`

## Build installers locally
| Goal | Command | Output |
|------|---------|--------|
| Windows, fast (debug) | `npm run tauri build -- --debug --bundles nsis` | `…/target/debug/bundle/nsis/*-setup.exe` |
| Windows, shippable (release) | `npm run tauri build -- --bundles nsis` | `…/target/release/bundle/nsis/*-setup.exe` |
| Windows `.msi` too | `npm run tauri build -- --bundles nsis,msi` | adds `…/bundle/msi/*.msi` |
| macOS (on a Mac) | `npm run tauri build` | `…/target/release/bundle/dmg/*.dmg` |

## Build BOTH Windows + macOS automatically (no Mac required)
Push this folder to a GitHub repo, then tag a release:
```bash
git init && git add . && git commit -m "Code Craft SEO Suite v0.1.0"
git remote add origin <your-repo-url>
git push -u origin main
git tag v0.1.0 && git push origin v0.1.0
```
`.github/workflows/release.yml` spins up Windows **and** macOS runners, builds the
installers, and attaches them to a **draft GitHub Release**. (Or trigger it manually
from the repo's *Actions* tab → *Release* → *Run workflow*.)

## Regenerate the app icon
```bash
npm run tauri icon app-icon.png      # any square PNG ≥ 1024×1024
```

## Native command contract (Rust ↔ frontend)
| Command | Purpose |
|---------|---------|
| `audit_site` | robots.txt-aware, rate-limited crawl → technical SEO issues |
| `fetch_html` | read-only page fetch so the Content Analyzer can score any URL (no CORS) |
| `check_rankings` | live SERP positions via **Serper.dev** (key in Settings) |
| `fetch_backlinks` | live backlinks via **DataForSEO** (key = `login:password`, in Settings) |

## Gotchas / notes
- `reqwest` must enable features `["gzip", "json"]` — the `json` feature is required for `.json()` request bodies (Serper / DataForSEO).
- User data persists via the webview's `localStorage` (survives restarts). A native **SQLite** schema lives in `src-tauri/src/db.rs`, initialized on launch and ready for a future migration off `localStorage`.
- Release profile in `src-tauri/Cargo.toml` is size-optimized (`opt-level="s"`, `lto=true`, `strip=true`) — great binaries, slower builds. Drop `lto`/`codegen-units` for faster local release builds.
- White-hat scope is deliberate: the suite analyzes and accelerates SEO; it does **not** mass-create spam links, auto-register accounts, solve CAPTCHAs, or evade bot protection.
