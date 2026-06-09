// API layer. Calls the native Rust backend via Tauri's `invoke` when running
// inside the desktop app; falls back to realistic behavior in the browser so
// the entire UI is usable under plain `vite dev` (no Rust toolchain required).
//
// Design note: the content-analysis SCORING lives once in TypeScript
// (src/lib/seoChecks.ts) and runs in the webview. The native side only provides
// a tiny `fetch_html` command to bypass the browser's cross-origin restriction —
// so the RankMath-style scorer is never duplicated in Rust.

import type { AuditResult, AuditIssue, ContentScore } from "./lib/types";
import { analyzeContent } from "./lib/seoChecks";

export type { AuditResult, AuditIssue, Severity, ContentScore } from "./lib/types";

export const isTauri =
  typeof window !== "undefined" &&
  ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);

export interface AuditOptions {
  url: string;
  depth: number;
  maxPages: number;
}

export interface AnalyzeRequest {
  url: string;
  focusKeyword: string;
  pastedContent?: string;
}

export class CorsError extends Error {
  constructor() {
    super("cors");
    this.name = "CorsError";
  }
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args);
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

// True when running as the hosted web app (a production build served by our Node
// backend) rather than the Tauri desktop app or the vite-dev mock preview.
export const isWeb = !isTauri && import.meta.env.PROD;

// POST helper for the web backend's JSON API.
async function api<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = (await res.json()) as { error?: string };
      if (j?.error) msg = j.error;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

// ---------------- Site Auditor ----------------

export async function audit(opts: AuditOptions): Promise<AuditResult> {
  if (isTauri) {
    return invoke<AuditResult>("audit_site", { opts });
  }
  if (isWeb) {
    return api<AuditResult>("audit", opts);
  }
  // vite-dev preview: cross-origin crawling is blocked by CORS, so return
  // representative sample findings. The live crawler runs in the native/web builds.
  await delay(850);
  return mockAudit(opts);
}

// ---------------- Content Analyzer ----------------

export async function analyze(req: AnalyzeRequest): Promise<ContentScore> {
  // 1. Pasted content always analyzes for real — works in every environment.
  if (req.pastedContent && req.pastedContent.trim()) {
    const looksLikeHtml = /<[a-z!/][\s\S]*>/i.test(req.pastedContent);
    return analyzeContent({
      url: req.url || "https://example.com/page",
      focusKeyword: req.focusKeyword,
      html: req.pastedContent,
      isPlainText: !looksLikeHtml,
    });
  }

  // 2. By URL — native/web fetch the HTML server-side (no CORS); TS engine scores it.
  if (isTauri) {
    const html = await invoke<string>("fetch_html", { url: req.url });
    return analyzeContent({ url: req.url, focusKeyword: req.focusKeyword, html });
  }
  if (isWeb) {
    const { html } = await api<{ html: string }>("fetch-html", { url: req.url });
    return analyzeContent({ url: req.url, focusKeyword: req.focusKeyword, html });
  }

  // 3. Browser by URL — try a direct fetch (same-origin or CORS-enabled hosts);
  //    otherwise surface a CORS hint so the user pastes content instead.
  try {
    const res = await fetch(req.url, { redirect: "follow" });
    const html = await res.text();
    return analyzeContent({ url: req.url, focusKeyword: req.focusKeyword, html });
  } catch {
    throw new CorsError();
  }
}

// ---------------- Rank Tracker (SERP) ----------------

export interface RankCheck {
  term: string;
  position: number; // 0 = not in top results
  url: string;
}

/**
 * Check live SERP positions for a set of terms. Native calls the Serper.dev API
 * (key stored in settings) through Rust to keep the key off the page and dodge
 * CORS. In the browser preview this is unavailable, so callers fall back to
 * locally stored history.
 */
export async function checkRankings(
  domain: string,
  terms: string[],
  apiKey: string,
  location = "United States",
): Promise<RankCheck[]> {
  if (isTauri) {
    return invoke<RankCheck[]>("check_rankings", { domain, terms, apiKey, location });
  }
  if (isWeb) {
    // The server holds the SERP key; the browser never sees it.
    return api<RankCheck[]>("check-rankings", { domain, terms, location });
  }
  throw new Error("Live rank checking runs in the native or web app.");
}

// ---------------- Backlink Gap (DataForSEO) ----------------

export interface LiveBacklink {
  sourceDomain: string;
  rank: number;
  anchor: string;
  target: string;
  dofollow: boolean;
  firstSeen: string;
}

/**
 * Fetch live backlinks for a domain via the DataForSEO Backlinks API. `apiKey`
 * is the DataForSEO "login:password" string (kept in settings). The call runs
 * in the Rust core so the credential never touches the page. Unavailable in the
 * browser preview — the module shows illustrative data there.
 */
export async function fetchBacklinks(domain: string, apiKey: string): Promise<LiveBacklink[]> {
  if (isTauri) {
    return invoke<LiveBacklink[]>("fetch_backlinks", { domain, apiKey });
  }
  if (isWeb) {
    // The server holds the DataForSEO key.
    return api<LiveBacklink[]>("fetch-backlinks", { domain });
  }
  throw new Error("Live backlink data runs in the native or web app.");
}

// ---------------- Mock data (browser auditor preview) ----------------

function mockAudit(opts: AuditOptions): AuditResult {
  const base = opts.url.replace(/\/+$/, "");
  const issues: AuditIssue[] = [
    { severity: "critical", type: "broken-link", message: "404 Not Found (internal link)", url: `${base}/services/old-page` },
    { severity: "critical", type: "missing-title", message: "Page has no <title> element", url: `${base}/landing/promo` },
    { severity: "critical", type: "broken-link", message: "500 Server Error on linked resource", url: `${base}/api/legacy` },
    { severity: "warning", type: "meta-description", message: "Meta description missing", url: `${base}/about` },
    { severity: "warning", type: "meta-description", message: "Meta description too long (182 chars)", url: `${base}/blog/seo-guide` },
    { severity: "warning", type: "h1", message: "Multiple <h1> tags on page (3)", url: `${base}/pricing` },
    { severity: "warning", type: "image-alt", message: "7 images missing alt text", url: `${base}/portfolio` },
    { severity: "warning", type: "redirect-chain", message: "Redirect chain: 3 hops to final URL", url: `${base}/old-home` },
    { severity: "warning", type: "page-speed", message: "Largest Contentful Paint 4.1s (slow)", url: `${base}/` },
    { severity: "notice", type: "canonical", message: "Self-referencing canonical missing", url: `${base}/contact` },
    { severity: "notice", type: "schema", message: "No structured data (Organization) detected", url: `${base}/` },
    { severity: "notice", type: "title-length", message: "Title under 30 chars — could be richer", url: `${base}/team` },
    { severity: "notice", type: "internal-links", message: "Orphan page: only 1 internal link in", url: `${base}/faq` },
  ];
  return {
    startUrl: opts.url,
    pagesCrawled: Math.min(opts.maxPages, 42),
    durationMs: 850 + issues.length * 60,
    issues,
    usingMock: true,
  };
}
