# Code Craft SEO Suite

A cross-platform (Windows + macOS) desktop SEO toolkit built with **Tauri** (Rust core) and a **Vite + TypeScript** frontend in the Code Craft blue theme.

> **White-hat by design.** This suite *analyzes* and *accelerates* SEO — it does not mass-create spam backlinks, register accounts on third-party sites, solve CAPTCHAs, or evade bot protection. That kind of automation gets client sites penalized by Google. We build the engine that ranks, sustainably.

## Modules

| Module | What it does | Status |
|--------|--------------|--------|
| **Content Analyzer** | RankMath-style focus-keyword scoring. Enter a keyword + a URL (or paste content) and get a **0–100 score** with the familiar grouped checklist — Basic SEO, Additional, Title Readability, Content Readability. Scoring runs locally in the webview; the native build fetches any URL directly (no CORS). | ✅ Live (local engine) |
| **Site Auditor** | Crawls a site (robots.txt-aware, rate-limited) and surfaces technical SEO issues: broken pages, missing/oversized title & meta, multiple H1s, missing alt text, no canonical, no structured data, slow responses, noindex. Every crawl is saved to a per-project **audit history**. | ✅ Live crawler (native) |
| **Rank Tracker** | Tracks keyword positions over time. Keywords persist per project; “Check now” pulls live Google positions via the **Serper.dev** API in the native core (key stays off the page). | ✅ Persistent; live check (native) |
| **Backlink Gap** | Monitors your backlinks and finds links competitors have that you don't. | 🟡 UI + data layer; needs backlink API |
| **Outreach CRM** | White-hat link building — prospects, stages, reply tracking. Prospects and pipeline stages persist per project. | ✅ Persistent CRM |
| **Projects** | Manage multiple sites. Each project keeps its own keywords, analyses, audits and outreach; switch the active project from the top bar. | ✅ Live |

**Persistence:** all data is stored locally via the webview store (`localStorage`), which the Tauri webview persists to disk — so the suite *remembers everything across restarts* in both the browser preview and the native app. A local **SQLite** schema (`src-tauri/src/db.rs`) is initialized and ready for a future native-storage migration.

## Architecture

```
codecraft-seo-suite/
├── src/                 # Vite + TS frontend (runs on Node alone)
│   ├── main.ts          # shell + nav + project switcher + router registration
│   ├── router.ts        # hash router
│   ├── api.ts           # Tauri invoke wrapper w/ browser fallback
│   ├── ui.ts            # shared render helpers
│   ├── lib/
│   │   ├── types.ts     # shared domain types
│   │   ├── store.ts     # persistent local store (projects, keywords, audits, …)
│   │   └── seoChecks.ts # the RankMath-style content-scoring engine
│   └── modules/         # dashboard, analyzer, auditor, ranktracker,
│                        #   backlinks, outreach, settings, projects
└── src-tauri/           # Rust native shell (needs the Rust toolchain)
    ├── src/
    │   ├── crawler.rs   # the white-hat Site Auditor crawler
    │   ├── commands.rs  # audit_site · fetch_html · check_rankings (Serper) · app_version
    │   └── db.rs        # SQLite schema (ready for native-storage migration)
    └── tauri.conf.json
```

The content-scoring engine lives **once** in TypeScript (`lib/seoChecks.ts`) and runs in the webview. Native Rust commands handle only what a browser can't: the rate-limited crawl (`audit_site`), cross-origin page fetch for the analyzer (`fetch_html`), and the secret-keyed SERP lookup (`check_rankings`). In a plain browser the analyzer works on **pasted content** (or same-origin URLs), the auditor shows representative findings, and everything else is fully functional — so the whole UI is testable with `npm run dev`, no Rust required.

## Develop

### Frontend only (no Rust needed)
```bash
npm install
npm run dev          # → http://localhost:1420  (uses mock data)
```

### Full native app (Windows + macOS)
Requires the one-time toolchain install (see below), then:
```bash
npm run tauri dev    # live native window with the real crawler
npm run tauri build  # produces installers (.msi/.exe on Windows, .dmg/.app on macOS)
```

## Toolchain prerequisites (native build)

- **Node 18+** — ✅ already installed
- **Rust** (stable, via [rustup](https://rustup.rs))
- **Windows:** Microsoft C++ Build Tools (Visual Studio Build Tools → "Desktop development with C++") + WebView2 (preinstalled on Win 11)
- **macOS:** Xcode Command Line Tools (`xcode-select --install`)

Generate app icons from a 1024×1024 PNG once:
```bash
npm run tauri icon path/to/logo.png
```

## Roadmap

- [x] RankMath-style Content Analyzer (focus-keyword 0–100 score + checklist)
- [x] Persistent local store — projects, keywords, analyses, audit history, prospects, settings
- [x] Multi-project support with a top-bar project switcher
- [x] Audit history view (per project)
- [x] Wire Rank Tracker to a SERP API (Serper.dev `check_rankings` command)
- [ ] Wire Backlink Gap to a backlink API (DataForSEO / Ahrefs / Majestic)
- [ ] Outreach email sending + reply tracking
- [ ] White-label PDF report export
- [ ] Migrate persistence to the native SQLite layer + keychain for secrets
- [ ] Optional: drive the Code Craft SEO agent team from the desktop UI
- [ ] Licensing + auto-update (for the sellable build)
