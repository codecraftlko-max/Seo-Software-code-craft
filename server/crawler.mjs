// White-hat site crawler for the Site Auditor — the Node/web counterpart of the
// Rust crawler. Same-host BFS up to a depth/page cap, robots.txt-aware,
// rate-limited, identifies itself with a descriptive User-Agent. It analyzes
// pages for technical-SEO issues; it never posts, logs in, or creates anything.

import * as cheerio from "cheerio";
import robotsParser from "robots-parser";

const USER_AGENT = "CodeCraftSEOSuite/0.1 (+https://www.coodecraft.com)";
const ROBOTS_AGENT = "CodeCraftSEOSuite";
const POLITE_DELAY_MS = 250;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithTimeout(url, ms = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(t);
  }
}

function issue(url, type, severity, message) {
  return { url, type, severity, message };
}

function normalize(href) {
  const u = new URL(href);
  u.hash = "";
  return u.href.replace(/\/$/, "");
}

export async function runAudit({ url, depth = 2, maxPages = 100 }) {
  const started = Date.now();
  const startUrl = new URL(url);
  const host = startUrl.host;

  // robots.txt
  let robots = null;
  try {
    const robotsUrl = new URL("/robots.txt", startUrl).href;
    const r = await fetchWithTimeout(robotsUrl);
    if (r.ok) robots = robotsParser(robotsUrl, await r.text());
  } catch {
    /* no robots.txt — proceed */
  }

  const issues = [];
  const visited = new Set([normalize(startUrl.href)]);
  const queue = [[startUrl.href, 0]];
  const cap = Math.max(1, Number(maxPages) || 1);
  let crawled = 0;

  while (queue.length && crawled < cap) {
    const [u, d] = queue.shift();
    if (robots && robots.isAllowed(u, ROBOTS_AGENT) === false) continue;

    await sleep(POLITE_DELAY_MS);

    const t0 = Date.now();
    let resp;
    try {
      resp = await fetchWithTimeout(u);
    } catch (e) {
      issues.push(issue(u, "fetch-error", "critical", `Request failed: ${e.message}`));
      continue;
    }
    const status = resp.status;
    const finalUrl = resp.url || u;
    const ctype = resp.headers.get("content-type") || "";
    const body = await resp.text();
    const elapsed = Date.now() - t0;
    crawled++;

    if (status >= 400) {
      issues.push(issue(finalUrl, "broken-link", "critical", `HTTP ${status} on internal page`));
      continue;
    }
    if (!ctype.includes("html")) continue;

    const { pageIssues, links } = analyze(finalUrl, body, elapsed);
    issues.push(...pageIssues);

    if (d < depth) {
      for (const href of links) {
        try {
          const abs = new URL(href, finalUrl);
          const web = abs.protocol === "http:" || abs.protocol === "https:";
          if (abs.host === host && web) {
            const key = normalize(abs.href);
            if (!visited.has(key) && visited.size < cap * 5) {
              visited.add(key);
              queue.push([abs.href, d + 1]);
            }
          }
        } catch {
          /* skip malformed URL */
        }
      }
    }
  }

  return {
    startUrl: url,
    pagesCrawled: crawled,
    durationMs: Date.now() - started,
    issues,
    usingMock: false,
  };
}

function analyze(url, body, elapsed) {
  const $ = cheerio.load(body);
  const issues = [];

  // <title>
  const title = $("title").first().text().trim();
  if (!title) {
    issues.push(issue(url, "missing-title", "critical", "Page has no <title> element"));
  } else if (title.length > 60) {
    issues.push(issue(url, "title-length", "notice", `Title is ${title.length} chars (>60 may truncate in SERPs)`));
  } else if (title.length < 30) {
    issues.push(issue(url, "title-length", "notice", `Title is ${title.length} chars — could be richer`));
  }

  // meta description
  const desc = $('meta[name="description"]').attr("content");
  if (desc == null) {
    issues.push(issue(url, "meta-description", "warning", "Meta description missing"));
  } else {
    const d = desc.trim();
    if (!d) issues.push(issue(url, "meta-description", "warning", "Meta description is empty"));
    else if (d.length > 160) issues.push(issue(url, "meta-description", "warning", `Meta description too long (${d.length} chars)`));
  }

  // headings
  const h1n = $("h1").length;
  if (h1n === 0) issues.push(issue(url, "h1", "warning", "No <h1> heading on page"));
  else if (h1n > 1) issues.push(issue(url, "h1", "warning", `Multiple <h1> tags on page (${h1n})`));

  // images without alt
  const missingAlt = $("img").filter((_, el) => !($(el).attr("alt") || "").trim()).length;
  if (missingAlt > 0) issues.push(issue(url, "image-alt", "warning", `${missingAlt} image(s) missing alt text`));

  // canonical
  if ($('link[rel="canonical"]').length === 0) issues.push(issue(url, "canonical", "notice", "No canonical link element"));

  // structured data
  if ($('script[type="application/ld+json"]').length === 0) issues.push(issue(url, "schema", "notice", "No JSON-LD structured data detected"));

  // noindex
  const robotsMeta = ($('meta[name="robots"]').attr("content") || "").toLowerCase();
  if (robotsMeta.includes("noindex")) issues.push(issue(url, "noindex", "warning", "Page is marked noindex"));

  // response time as a page-speed proxy
  if (elapsed > 2000) issues.push(issue(url, "page-speed", "warning", `Slow server response: ${elapsed} ms`));

  // collect links for the crawl frontier
  const links = [];
  $("a[href]").each((_, el) => {
    const h = $(el).attr("href");
    if (h && !h.startsWith("#") && !h.startsWith("mailto:") && !h.startsWith("tel:") && !h.startsWith("javascript:")) {
      links.push(h);
    }
  });

  return { pageIssues: issues, links };
}
