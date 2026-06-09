// The content-analysis engine — the RankMath-style focus-keyword scorer.
//
// Given a focus keyword and a page (full HTML, an HTML fragment, or plain text)
// it produces a 0-100 score and the familiar grouped checklist. It is pure and
// runs in any DOM environment (browser preview or the native Tauri webview).

import type { ContentScore, SeoCheck, CheckStatus } from "./types";

export interface AnalyzerInput {
  url: string;
  focusKeyword: string;
  html: string;
  isPlainText?: boolean;
}

// Power / sentiment words RankMath looks for in titles.
const POWER_WORDS = [
  "best", "free", "easy", "ultimate", "guide", "how", "why", "tips", "top",
  "new", "proven", "fast", "simple", "essential", "complete", "review",
  "checklist", "boost", "improve", "instantly", "powerful", "expert",
];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function countOccurrences(haystack: string, needle: string): number {
  const h = norm(haystack);
  const n = norm(needle);
  if (!n) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = h.indexOf(n, idx)) !== -1) {
    count++;
    idx += n.length;
  }
  return count;
}

interface Parsed {
  title: string;
  description: string;
  bodyText: string;
  headings: string[];
  imgAlts: string[];
  imageCount: number;
  imagesMissingAlt: number;
  internalLinks: number;
  externalLinks: number;
}

function parse(input: AnalyzerInput): Parsed {
  const host = safeHost(input.url);

  if (input.isPlainText) {
    const lines = input.html.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    return {
      title: lines[0] ?? "",
      description: "",
      bodyText: input.html,
      headings: [],
      imgAlts: [],
      imageCount: 0,
      imagesMissingAlt: 0,
      internalLinks: 0,
      externalLinks: 0,
    };
  }

  const doc = new DOMParser().parseFromString(input.html, "text/html");
  doc.querySelectorAll("script,style,noscript,template").forEach((n) => n.remove());

  const title =
    doc.querySelector("title")?.textContent?.trim() ||
    doc.querySelector("h1")?.textContent?.trim() ||
    "";

  const description =
    doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ||
    doc.querySelector('meta[property="og:description"]')?.getAttribute("content")?.trim() ||
    "";

  const main = doc.querySelector("main, article") ?? doc.body ?? doc.documentElement;
  const bodyText = (main?.textContent ?? "").replace(/\s+/g, " ").trim();

  const headings = Array.from(doc.querySelectorAll("h2,h3,h4,h5,h6"))
    .map((h) => h.textContent?.trim() ?? "")
    .filter(Boolean);

  const imgs = Array.from(doc.querySelectorAll("img"));
  const imgAlts = imgs.map((i) => i.getAttribute("alt")?.trim() ?? "");
  const imagesMissingAlt = imgAlts.filter((a) => a === "").length;

  let internalLinks = 0;
  let externalLinks = 0;
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    const href = a.getAttribute("href") ?? "";
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
    const linkHost = safeHost(href, host);
    if (linkHost && host && linkHost !== host) externalLinks++;
    else internalLinks++;
  }

  return {
    title,
    description,
    bodyText,
    headings,
    imgAlts,
    imageCount: imgs.length,
    imagesMissingAlt,
    internalLinks,
    externalLinks,
  };
}

function safeHost(u: string, base?: string): string {
  try {
    return new URL(u, base ? `https://${base}` : undefined).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function slugFromUrl(u: string): string {
  try {
    return new URL(u).pathname;
  } catch {
    return u;
  }
}

export function analyzeContent(input: AnalyzerInput): ContentScore {
  const kw = input.focusKeyword.trim();
  const p = parse(input);
  const words = p.bodyText ? p.bodyText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const kwInBody = countOccurrences(p.bodyText, kw);
  const density = wordCount > 0 ? (kwInBody / wordCount) * 100 : 0;
  const slug = slugFromUrl(input.url);

  const first10 = words.slice(0, Math.max(1, Math.ceil(wordCount * 0.1))).join(" ");
  const kwInTitle = kw ? countOccurrences(p.title, kw) > 0 : false;
  const titleNorm = norm(p.title);
  const kwNorm = norm(kw);
  const kwAtTitleStart =
    kwInTitle && titleNorm.indexOf(kwNorm) <= Math.floor(titleNorm.length / 2);

  const checks: SeoCheck[] = [];
  const add = (
    group: SeoCheck["group"],
    id: string,
    label: string,
    status: CheckStatus,
    weight: number,
    detail?: string,
  ) => checks.push({ group, id, label, status, weight, detail });

  const has = (b: boolean): CheckStatus => (b ? "good" : "bad");

  // ---------- Basic SEO ----------
  add("basic", "kw-title", "Focus keyword in the SEO title", has(kwInTitle), 3);
  add(
    "basic",
    "kw-desc",
    "Focus keyword in the meta description",
    has(kw ? countOccurrences(p.description, kw) > 0 : false),
    2,
    p.description ? undefined : "No meta description found",
  );
  add(
    "basic",
    "kw-url",
    "Focus keyword in the URL",
    has(kw ? norm(slug).includes(kwNorm.replace(/\s+/g, "-")) || norm(slug).includes(kwNorm) : false),
    2,
  );
  add(
    "basic",
    "kw-first10",
    "Focus keyword at the beginning of the content",
    has(kw ? countOccurrences(first10, kw) > 0 : false),
    3,
  );
  add(
    "basic",
    "kw-content",
    "Focus keyword appears in the content",
    kwInBody >= 1 ? "good" : "bad",
    2,
    `${kwInBody} occurrence${kwInBody === 1 ? "" : "s"}`,
  );
  add(
    "basic",
    "content-length",
    "Content is comprehensive (word count)",
    wordCount >= 600 ? "good" : wordCount >= 300 ? "ok" : "bad",
    3,
    `${wordCount} words`,
  );

  // ---------- Additional ----------
  add(
    "additional",
    "kw-subheading",
    "Focus keyword in a subheading (H2–H6)",
    has(kw ? p.headings.some((h) => countOccurrences(h, kw) > 0) : false),
    2,
    `${p.headings.length} subheadings`,
  );
  add(
    "additional",
    "kw-alt",
    "Focus keyword in image alt text",
    p.imageCount === 0
      ? "bad"
      : has(kw ? p.imgAlts.some((a) => countOccurrences(a, kw) > 0) : false),
    1,
    p.imageCount === 0 ? "No images on the page" : undefined,
  );
  add(
    "additional",
    "density",
    "Keyword density is in the ideal range",
    density >= 0.5 && density <= 2.5 ? "good" : density > 0 && density < 4 ? "ok" : "bad",
    2,
    `${density.toFixed(2)}%`,
  );
  add(
    "additional",
    "url-length",
    "URL is short and clean",
    slug.length <= 75 ? "good" : "ok",
    1,
    `${slug.length} chars`,
  );
  add(
    "additional",
    "internal-links",
    "Links to internal resources",
    has(p.internalLinks > 0),
    2,
    `${p.internalLinks} internal`,
  );
  add(
    "additional",
    "external-links",
    "Links to external resources",
    has(p.externalLinks > 0),
    1,
    `${p.externalLinks} external`,
  );

  // ---------- Title readability ----------
  add("title", "title-kw-start", "Focus keyword near the start of the title", has(kwAtTitleStart), 2);
  add(
    "title",
    "title-length",
    "Title length is optimal (15–60 chars)",
    p.title.length >= 15 && p.title.length <= 60 ? "good" : p.title.length > 0 ? "ok" : "bad",
    1,
    `${p.title.length} chars`,
  );
  add(
    "title",
    "title-number",
    "Title contains a number",
    has(/\d/.test(p.title)),
    1,
  );
  add(
    "title",
    "title-power",
    "Title contains a power or sentiment word",
    has(POWER_WORDS.some((w) => titleNorm.includes(w))),
    1,
  );

  // ---------- Content readability ----------
  add(
    "readability",
    "uses-media",
    "Page uses images or media",
    has(p.imageCount > 0),
    1,
    `${p.imageCount} images`,
  );
  add(
    "readability",
    "alt-coverage",
    "Most images have alt text",
    p.imageCount === 0
      ? "ok"
      : p.imagesMissingAlt === 0
        ? "good"
        : p.imagesMissingAlt <= p.imageCount / 2
          ? "ok"
          : "bad",
    1,
    p.imageCount ? `${p.imagesMissingAlt} of ${p.imageCount} missing alt` : undefined,
  );
  add(
    "readability",
    "has-meta-desc",
    "Page has a meta description",
    p.description ? (p.description.length <= 160 ? "good" : "ok") : "bad",
    1,
    p.description ? `${p.description.length} chars` : "Missing",
  );

  const value = (s: CheckStatus) => (s === "good" ? 1 : s === "ok" ? 0.5 : 0);
  const totalWeight = checks.reduce((a, c) => a + c.weight, 0);
  const earned = checks.reduce((a, c) => a + value(c.status) * c.weight, 0);
  const score = totalWeight > 0 ? Math.round((earned / totalWeight) * 100) : 0;

  const readingTimeMin = Math.max(1, Math.round(wordCount / 200));

  return {
    url: input.url,
    focusKeyword: kw,
    score,
    grade: gradeFor(score),
    checks,
    stats: {
      titleLength: p.title.length,
      descLength: p.description.length,
      wordCount,
      keywordDensity: Number(density.toFixed(2)),
      internalLinks: p.internalLinks,
      externalLinks: p.externalLinks,
      images: p.imageCount,
      imagesMissingAlt: p.imagesMissingAlt,
      readingTimeMin,
    },
  };
}

export function gradeFor(score: number): string {
  if (score >= 81) return "Good";
  if (score >= 51) return "Needs work";
  return "Poor";
}

export function scoreColor(score: number): string {
  if (score >= 81) return "#18a957";
  if (score >= 51) return "#f5a623";
  return "#e5484d";
}
