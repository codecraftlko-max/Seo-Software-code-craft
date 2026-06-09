use std::time::Duration;

use serde::Serialize;

use crate::crawler::{self, AuditOptions, AuditResult};

const USER_AGENT: &str = "CodeCraftSEOSuite/0.1 (+https://www.coodecraft.com)";

/// Crawl a site and return technical SEO findings. Invoked from the frontend as
/// `invoke("audit_site", { opts })`.
#[tauri::command]
pub async fn audit_site(opts: AuditOptions) -> Result<AuditResult, String> {
    crawler::run_audit(opts).await
}

/// Fetch a URL's raw HTML, bypassing the webview's cross-origin restriction so
/// the Content Analyzer can score any page by URL. Read-only GET — it does not
/// post, log in, or modify anything.
#[tauri::command]
pub async fn fetch_html(url: String) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP {} fetching {url}", status.as_u16()));
    }
    resp.text().await.map_err(|e| e.to_string())
}

#[derive(Debug, Serialize)]
pub struct RankCheck {
    pub term: String,
    pub position: i64, // 0 = not found within the returned results
    pub url: String,
}

/// Check live SERP positions for a domain across a set of terms via the
/// Serper.dev API. The key is supplied by the caller (kept in local settings)
/// and never embedded in the app. This reads Google results — it does not
/// automate clicks or manipulate rankings.
#[tauri::command]
pub async fn check_rankings(
    domain: String,
    terms: Vec<String>,
    api_key: String,
    location: String,
) -> Result<Vec<RankCheck>, String> {
    if api_key.trim().is_empty() {
        return Err("Missing Serper API key — add it in Settings.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    let target = domain.trim().trim_start_matches("www.").to_lowercase();
    let loc = if location.trim().is_empty() { "United States".to_string() } else { location };
    let mut out = Vec::with_capacity(terms.len());

    for term in terms {
        let body = serde_json::json!({ "q": term, "location": loc, "num": 30 });
        let resp = client
            .post("https://google.serper.dev/search")
            .header("X-API-KEY", api_key.trim())
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("Serper API error: HTTP {}", resp.status().as_u16()));
        }
        let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;

        let mut position = 0i64;
        let mut found_url = String::new();
        if let Some(items) = json.get("organic").and_then(|v| v.as_array()) {
            for item in items {
                let link = item.get("link").and_then(|l| l.as_str()).unwrap_or("");
                if let Ok(u) = url::Url::parse(link) {
                    if let Some(h) = u.host_str() {
                        let h = h.trim_start_matches("www.").to_lowercase();
                        if h == target || h.ends_with(&format!(".{target}")) {
                            position = item.get("position").and_then(|p| p.as_i64()).unwrap_or(0);
                            found_url = link.to_string();
                            break;
                        }
                    }
                }
            }
        }
        out.push(RankCheck { term, position, url: found_url });
        // Be polite to the API between queries.
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    Ok(out)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BacklinkRow {
    pub source_domain: String,
    pub rank: i64,
    pub anchor: String,
    pub target: String,
    pub dofollow: bool,
    pub first_seen: String,
}

/// Fetch live backlinks for a domain via the DataForSEO Backlinks API.
/// `api_key` is "login:password" (DataForSEO uses HTTP Basic auth). Read-only —
/// it reads backlink data, it does not create links.
#[tauri::command]
pub async fn fetch_backlinks(domain: String, api_key: String) -> Result<Vec<BacklinkRow>, String> {
    let (login, password) = api_key
        .split_once(':')
        .ok_or("DataForSEO key must be in 'login:password' form (set it in Settings).")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    let body = serde_json::json!([{
        "target": domain.trim(),
        "limit": 100,
        "mode": "as_is",
        "order_by": ["rank,desc"],
        "backlinks_status_type": "live"
    }]);
    let resp = client
        .post("https://api.dataforseo.com/v3/backlinks/backlinks/live")
        .basic_auth(login, Some(password))
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("DataForSEO error: HTTP {}", resp.status().as_u16()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    if let Some(items) = json.pointer("/tasks/0/result/0/items").and_then(|v| v.as_array()) {
        for it in items {
            out.push(BacklinkRow {
                source_domain: it.get("domain_from").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                rank: it.get("rank").and_then(|v| v.as_i64()).unwrap_or(0),
                anchor: it.get("anchor").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                target: it.get("url_to").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                dofollow: it.get("dofollow").and_then(|v| v.as_bool()).unwrap_or(false),
                first_seen: it.get("first_seen").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            });
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
