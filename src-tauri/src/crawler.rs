//! White-hat site crawler for the Site Auditor.
//!
//! Crawls same-host pages breadth-first up to a depth/page cap, honours
//! robots.txt, identifies itself with a descriptive User-Agent, and rate-limits
//! requests. It surfaces common technical-SEO issues (missing title/meta,
//! multiple H1s, missing alt text, no canonical, no structured data, slow
//! responses, and broken internal pages). It never registers accounts, posts
//! content, or attempts to evade bot protection.

use std::collections::{HashSet, VecDeque};
use std::time::{Duration, Instant};

use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};
use url::Url;

const USER_AGENT: &str = "CodeCraftSEOSuite/0.1 (+https://www.coodecraft.com)";
const ROBOTS_AGENT: &str = "CodeCraftSEOSuite";
const POLITE_DELAY_MS: u64 = 250;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditOptions {
    pub url: String,
    pub depth: u32,
    pub max_pages: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditIssue {
    pub url: String,
    pub r#type: String,
    pub severity: String,
    pub message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditResult {
    pub start_url: String,
    pub pages_crawled: u32,
    pub duration_ms: u64,
    pub issues: Vec<AuditIssue>,
    pub using_mock: bool,
}

pub async fn run_audit(opts: AuditOptions) -> Result<AuditResult, String> {
    let started = Instant::now();
    let start_url = Url::parse(&opts.url).map_err(|e| format!("Invalid URL: {e}"))?;
    let host = start_url
        .host_str()
        .ok_or_else(|| "URL has no host".to_string())?
        .to_string();

    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|e| e.to_string())?;

    let robots = fetch_robots(&client, &start_url).await;

    let mut issues: Vec<AuditIssue> = Vec::new();
    let mut visited: HashSet<String> = HashSet::new();
    let mut queue: VecDeque<(Url, u32)> = VecDeque::new();
    visited.insert(normalize(&start_url));
    queue.push_back((start_url.clone(), 0));

    let mut crawled: u32 = 0;
    let cap = opts.max_pages.max(1);

    while let Some((url, depth)) = queue.pop_front() {
        if crawled >= cap {
            break;
        }
        if let Some(r) = &robots {
            if !r.allowed(url.as_str()) {
                continue;
            }
        }

        // Be polite: pause between requests.
        tokio::time::sleep(Duration::from_millis(POLITE_DELAY_MS)).await;

        let t0 = Instant::now();
        let resp = match client.get(url.clone()).send().await {
            Ok(r) => r,
            Err(e) => {
                issues.push(issue(url.as_str(), "fetch-error", "critical", &format!("Request failed: {e}")));
                continue;
            }
        };

        let status = resp.status();
        let final_url = resp.url().clone();
        let ctype = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string();
        let body = resp.text().await.unwrap_or_default();
        let elapsed = t0.elapsed();
        crawled += 1;

        if status.is_client_error() || status.is_server_error() {
            issues.push(issue(
                final_url.as_str(),
                "broken-link",
                "critical",
                &format!("HTTP {} on internal page", status.as_u16()),
            ));
            continue;
        }

        if !ctype.contains("html") {
            continue; // skip non-HTML resources (PDFs, images, etc.)
        }

        // Parse + analyze synchronously so the (non-Send) Html never crosses an await.
        let (mut page_issues, links) = analyze(&final_url, &body, elapsed);
        issues.append(&mut page_issues);

        if depth < opts.depth {
            for href in links {
                if let Ok(abs) = final_url.join(&href) {
                    let same_host = abs.host_str() == Some(host.as_str());
                    let web = abs.scheme() == "http" || abs.scheme() == "https";
                    if same_host && web {
                        let key = normalize(&abs);
                        if !visited.contains(&key) && visited.len() < cap as usize * 5 {
                            visited.insert(key);
                            queue.push_back((abs, depth + 1));
                        }
                    }
                }
            }
        }
    }

    Ok(AuditResult {
        start_url: opts.url,
        pages_crawled: crawled,
        duration_ms: started.elapsed().as_millis() as u64,
        issues,
        using_mock: false,
    })
}

async fn fetch_robots(client: &reqwest::Client, base: &Url) -> Option<texting_robots::Robot> {
    let robots_url = base.join("/robots.txt").ok()?;
    let resp = client.get(robots_url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let txt = resp.text().await.ok()?;
    texting_robots::Robot::new(ROBOTS_AGENT, txt.as_bytes()).ok()
}

/// Analyze a single HTML document. Returns issues plus discovered link hrefs.
fn analyze(url: &Url, body: &str, elapsed: Duration) -> (Vec<AuditIssue>, Vec<String>) {
    let mut issues = Vec::new();
    let doc = Html::parse_document(body);
    let us = url.as_str();

    let sel_title = Selector::parse("title").unwrap();
    let sel_desc = Selector::parse(r#"meta[name="description"]"#).unwrap();
    let sel_h1 = Selector::parse("h1").unwrap();
    let sel_img = Selector::parse("img").unwrap();
    let sel_canonical = Selector::parse(r#"link[rel="canonical"]"#).unwrap();
    let sel_ldjson = Selector::parse(r#"script[type="application/ld+json"]"#).unwrap();
    let sel_a = Selector::parse("a[href]").unwrap();
    let sel_robots = Selector::parse(r#"meta[name="robots"]"#).unwrap();

    // <title>
    match doc.select(&sel_title).next() {
        None => issues.push(issue(us, "missing-title", "critical", "Page has no <title> element")),
        Some(t) => {
            let len = t.text().collect::<String>().trim().chars().count();
            if len == 0 {
                issues.push(issue(us, "missing-title", "critical", "Title element is empty"));
            } else if len > 60 {
                issues.push(issue(us, "title-length", "notice", &format!("Title is {len} chars (>60 may truncate in SERPs)")));
            } else if len < 30 {
                issues.push(issue(us, "title-length", "notice", &format!("Title is {len} chars — could be richer")));
            }
        }
    }

    // meta description
    match doc.select(&sel_desc).next().and_then(|m| m.value().attr("content").map(str::to_string)) {
        None => issues.push(issue(us, "meta-description", "warning", "Meta description missing")),
        Some(c) => {
            let len = c.trim().chars().count();
            if len == 0 {
                issues.push(issue(us, "meta-description", "warning", "Meta description is empty"));
            } else if len > 160 {
                issues.push(issue(us, "meta-description", "warning", &format!("Meta description too long ({len} chars)")));
            }
        }
    }

    // headings
    let h1n = doc.select(&sel_h1).count();
    if h1n == 0 {
        issues.push(issue(us, "h1", "warning", "No <h1> heading on page"));
    } else if h1n > 1 {
        issues.push(issue(us, "h1", "warning", &format!("Multiple <h1> tags on page ({h1n})")));
    }

    // images without alt
    let missing_alt = doc
        .select(&sel_img)
        .filter(|i| i.value().attr("alt").map_or(true, |a| a.trim().is_empty()))
        .count();
    if missing_alt > 0 {
        issues.push(issue(us, "image-alt", "warning", &format!("{missing_alt} image(s) missing alt text")));
    }

    // canonical
    if doc.select(&sel_canonical).next().is_none() {
        issues.push(issue(us, "canonical", "notice", "No canonical link element"));
    }

    // structured data
    if doc.select(&sel_ldjson).next().is_none() {
        issues.push(issue(us, "schema", "notice", "No JSON-LD structured data detected"));
    }

    // noindex
    if let Some(m) = doc.select(&sel_robots).next() {
        if let Some(content) = m.value().attr("content") {
            if content.to_lowercase().contains("noindex") {
                issues.push(issue(us, "noindex", "warning", "Page is marked noindex"));
            }
        }
    }

    // response time as a page-speed proxy
    let ms = elapsed.as_millis();
    if ms > 2000 {
        issues.push(issue(us, "page-speed", "warning", &format!("Slow server response: {ms} ms")));
    }

    // collect links for the crawl frontier
    let links: Vec<String> = doc
        .select(&sel_a)
        .filter_map(|a| a.value().attr("href"))
        .filter(|h| {
            !h.starts_with('#')
                && !h.starts_with("mailto:")
                && !h.starts_with("tel:")
                && !h.starts_with("javascript:")
        })
        .map(str::to_string)
        .collect();

    (issues, links)
}

fn issue(url: &str, kind: &str, severity: &str, message: &str) -> AuditIssue {
    AuditIssue {
        url: url.to_string(),
        r#type: kind.to_string(),
        severity: severity.to_string(),
        message: message.to_string(),
    }
}

fn normalize(u: &Url) -> String {
    let mut c = u.clone();
    c.set_fragment(None);
    c.as_str().trim_end_matches('/').to_string()
}
