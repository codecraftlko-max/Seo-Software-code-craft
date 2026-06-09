// Code Craft SEO Suite — web backend.
// Serves the built frontend (../dist) and exposes the few operations a browser
// can't do directly: the rate-limited crawl, a cross-origin page fetch for the
// Content Analyzer, and secret-keyed SERP / backlink lookups. API keys live in
// server env vars and never reach the browser. Read-only, white-hat only.

import "dotenv/config";

import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAudit } from "./crawler.mjs";
import { authRouter } from "./auth.mjs";
import { billingRouter } from "./billing.mjs";
import { adminRouter } from "./admin.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
// Capture the raw body too, so payment webhooks can verify signatures.
app.use(express.json({ limit: "2mb", verify: (req, _res, buf) => { req.rawBody = buf; } }));

const USER_AGENT = "CodeCraftSEOSuite/0.1 (+https://www.coodecraft.com)";
const SERPER_API_KEY = process.env.SERPER_API_KEY || "";
const DATAFORSEO_KEY = process.env.DATAFORSEO_KEY || ""; // "login:password"

app.get("/api/health", (_req, res) => res.json({ ok: true, version: "0.1.0" }));

// Accounts + 10-day trial licensing.
app.use("/api/auth", authRouter());

// Billing — card (Stripe) + crypto (Coinbase Commerce) checkout.
app.use("/api/billing", billingRouter());

// Admin — full access to users, plans, trials, stats.
app.use("/api/admin", adminRouter());

// Site Auditor — robots-aware crawl.
app.post("/api/audit", async (req, res) => {
  try {
    const { url, depth = 2, maxPages = 100 } = req.body || {};
    if (!url) return res.status(400).json({ error: "url is required" });
    const result = await runAudit({ url, depth: Number(depth), maxPages: Number(maxPages) });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Content Analyzer by URL — fetch HTML server-side (bypasses CORS).
app.post("/api/fetch-html", async (req, res) => {
  try {
    const { url } = req.body || {};
    if (!url) return res.status(400).json({ error: "url is required" });
    const r = await fetch(url, { headers: { "User-Agent": USER_AGENT }, redirect: "follow" });
    if (!r.ok) return res.status(502).json({ error: `HTTP ${r.status} fetching ${url}` });
    res.json({ html: await r.text() });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Rank Tracker — live SERP positions via Serper.dev (server-held key).
app.post("/api/check-rankings", async (req, res) => {
  try {
    if (!SERPER_API_KEY) return res.status(400).json({ error: "Server SERPER_API_KEY is not configured." });
    const { domain, terms = [], location = "United States" } = req.body || {};
    const target = String(domain || "").trim().replace(/^www\./, "").toLowerCase();
    const out = [];
    for (const term of terms) {
      const r = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: { "X-API-KEY": SERPER_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ q: term, location, num: 30 }),
      });
      if (!r.ok) return res.status(502).json({ error: `Serper API error: HTTP ${r.status}` });
      const j = await r.json();
      let position = 0;
      let url = "";
      for (const it of j.organic || []) {
        try {
          const h = new URL(it.link).host.replace(/^www\./, "").toLowerCase();
          if (h === target || h.endsWith("." + target)) {
            position = it.position || 0;
            url = it.link;
            break;
          }
        } catch {
          /* skip */
        }
      }
      out.push({ term, position, url });
      await new Promise((r2) => setTimeout(r2, 200));
    }
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Backlink Gap — live backlinks via DataForSEO (server-held login:password).
app.post("/api/fetch-backlinks", async (req, res) => {
  try {
    if (!DATAFORSEO_KEY || !DATAFORSEO_KEY.includes(":")) {
      return res.status(400).json({ error: "Server DATAFORSEO_KEY is not configured (login:password)." });
    }
    const { domain } = req.body || {};
    const auth = Buffer.from(DATAFORSEO_KEY).toString("base64");
    const r = await fetch("https://api.dataforseo.com/v3/backlinks/backlinks/live", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        { target: String(domain || "").trim(), limit: 100, mode: "as_is", order_by: ["rank,desc"], backlinks_status_type: "live" },
      ]),
    });
    if (!r.ok) return res.status(502).json({ error: `DataForSEO error: HTTP ${r.status}` });
    const j = await r.json();
    const items = j?.tasks?.[0]?.result?.[0]?.items || [];
    res.json(
      items.map((it) => ({
        sourceDomain: it.domain_from || "",
        rank: it.rank || 0,
        anchor: it.anchor || "",
        target: it.url_to || "",
        dofollow: !!it.dofollow,
        firstSeen: it.first_seen || "",
      })),
    );
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// ---- Downloads (desktop trial installers) ----
const downloadsDir = path.join(__dirname, "downloads");
app.get("/download/windows", (_req, res) => {
  const f = path.join(downloadsDir, "CodeCraftSEOSuite-Setup-Windows.exe");
  if (fs.existsSync(f)) return res.download(f);
  res
    .status(404)
    .type("html")
    .send("<h1>Windows installer not staged</h1><p>Build it with <code>npm run tauri build</code> and place the .exe at <code>server/downloads/CodeCraftSEOSuite-Setup-Windows.exe</code>.</p>");
});
app.get("/download/mac", (_req, res) => {
  const f = path.join(downloadsDir, "CodeCraftSEOSuite-Setup-Mac.dmg");
  if (fs.existsSync(f)) return res.download(f);
  res
    .status(200)
    .type("html")
    .send("<h1>macOS build</h1><p>The .dmg is produced by the GitHub Actions release pipeline (<code>.github/workflows/release.yml</code>). Place it at <code>server/downloads/CodeCraftSEOSuite-Setup-Mac.dmg</code> to enable this download.</p>");
});

// ---- The dashboard app (SPA) at /app ----
const dist = path.join(__dirname, "..", "dist");
app.use("/assets", express.static(path.join(dist, "assets")));
app.get(["/app", "/app/*"], (_req, res) => res.sendFile(path.join(dist, "index.html")));

// ---- The marketing site at / + admin at /admin ----
const landingDir = path.join(__dirname, "public");
app.use(express.static(landingDir));
app.get("/admin", (_req, res) => res.sendFile(path.join(landingDir, "admin.html")));
app.get("*", (_req, res) => res.sendFile(path.join(landingDir, "index.html")));

const port = process.env.PORT || 8787;
app.listen(port, () => {
  console.log(`Code Craft SEO Suite web server listening on http://localhost:${port}`);
});
