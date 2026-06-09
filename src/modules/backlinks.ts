import { pageHeader, statCard, escapeHtml, infoBanner, shorten } from "../ui";
import { fetchBacklinks, isTauri, isWeb, type LiveBacklink } from "../api";
import { getSettings, getActiveProject } from "../lib/store";

interface GapLink {
  domain: string;
  dr: number;
  linksTo: string[]; // competitors that have this link
}

// Competitor gap stays illustrative for now — DataForSEO's competitor/intersection
// endpoint is a separate integration on the roadmap.
const gap: GapLink[] = [
  { domain: "clutch.co", dr: 91, linksTo: ["competitor-a", "competitor-b", "competitor-c"] },
  { domain: "goodfirms.co", dr: 84, linksTo: ["competitor-a", "competitor-b"] },
  { domain: "designrush.com", dr: 80, linksTo: ["competitor-b", "competitor-c"] },
  { domain: "g2.com", dr: 92, linksTo: ["competitor-a"] },
  { domain: "trustpilot.com", dr: 94, linksTo: ["competitor-c"] },
];

// Cached live results for the current view (cleared on re-navigation).
let liveLinks: LiveBacklink[] | null = null;

export function renderBacklinks(root: HTMLElement): void {
  const project = getActiveProject();
  const { backlinkApiKey } = getSettings();
  const hasKey = backlinkApiKey.trim().length > 0;

  const refDomains = liveLinks ? new Set(liveLinks.map((l) => l.sourceDomain)).size : 0;
  const dofollow = liveLinks ? liveLinks.filter((l) => l.dofollow).length : 0;

  const linkRows =
    liveLinks && liveLinks.length
      ? liveLinks
          .map(
            (l) => `<tr>
        <td><strong>${escapeHtml(l.sourceDomain)}</strong></td>
        <td>${l.rank}</td>
        <td>${escapeHtml(l.anchor || "—")}</td>
        <td class="mono truncate"><a href="${escapeHtml(l.target)}" title="${escapeHtml(l.target)}" target="_blank" rel="noreferrer">${escapeHtml(shorten(l.target))}</a></td>
        <td>${l.dofollow ? `<span class="badge badge-up">dofollow</span>` : `<span class="badge badge-flat">nofollow</span>`}</td>
      </tr>`,
          )
          .join("")
      : `<tr><td colspan="5" class="empty">${
          hasKey
            ? 'Click “Fetch live backlinks” to load data for ' + escapeHtml(project.domain) + "."
            : "Add your DataForSEO key under Settings, then fetch."
        }</td></tr>`;

  const gapRows = gap
    .map(
      (g) => `<tr>
        <td><strong>${escapeHtml(g.domain)}</strong></td>
        <td>${g.dr}</td>
        <td>${g.linksTo.length} competitor${g.linksTo.length > 1 ? "s" : ""}</td>
        <td class="truncate">${escapeHtml(shorten(g.linksTo.join(", ")))}</td>
        <td><span class="pill-status s-contacted">opportunity</span></td>
      </tr>`,
    )
    .join("");

  root.innerHTML = `
    ${pageHeader("Backlink Gap", `Monitor backlinks for ${escapeHtml(project.domain)} and find links competitors have that you don't — then earn them, white-hat.`)}
    ${infoBanner(
      isTauri
        ? "Live backlinks use the DataForSEO API. Add your <code>login:password</code> key under <a href='#/settings'>Settings</a> as the backlink key, then fetch."
        : "Live backlink data runs in the native app. The competitor gap below is illustrative until you add a key and run the desktop build.",
    )}
    <div class="stat-grid">
      ${statCard("Backlinks", liveLinks ? liveLinks.length : "—")}
      ${statCard("Referring domains", liveLinks ? refDomains : "—", "unique", "#207de9")}
      ${statCard("Dofollow", liveLinks ? dofollow : "—", "of total", "#18a957")}
      ${statCard("Gap targets", gap.length, "to pursue", "#207de9")}
    </div>
    <div class="card">
      <div class="card-head">
        <h2>Your backlinks</h2>
        <span class="muted">${liveLinks ? "live · DataForSEO" : "not loaded"}</span>
      </div>
      <div class="form-row" style="margin-bottom:14px">
        <button id="bl-fetch" class="btn btn-primary"${isWeb || (hasKey && isTauri) ? "" : " disabled"}>Fetch live backlinks</button>
        <span id="bl-msg" class="muted"></span>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Source domain</th><th>Rank</th><th>Anchor</th><th>Links to</th><th>Type</th></tr></thead>
        <tbody>${linkRows}</tbody>
      </table></div>
    </div>
    <div class="card">
      <div class="card-head"><h2>Competitor gap</h2><span class="muted">illustrative — links rivals have, you don't</span></div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Domain</th><th>DR</th><th>Held by</th><th>Competitors</th><th></th></tr></thead>
        <tbody>${gapRows}</tbody>
      </table></div>
    </div>
  `;

  root.querySelector<HTMLButtonElement>("#bl-fetch")?.addEventListener("click", () => runFetch(root));
}

async function runFetch(root: HTMLElement): Promise<void> {
  const msg = root.querySelector<HTMLElement>("#bl-msg");
  const project = getActiveProject();
  const { backlinkApiKey } = getSettings();
  if (!isTauri && !isWeb) {
    if (msg) msg.textContent = "Live data runs in the native or web app.";
    return;
  }
  if (isTauri && !backlinkApiKey.trim()) {
    if (msg) msg.textContent = "Add your DataForSEO key in Settings first.";
    return;
  }
  if (msg) msg.textContent = "Fetching backlinks…";
  try {
    liveLinks = await fetchBacklinks(project.domain, backlinkApiKey);
    renderBacklinks(root);
  } catch (e) {
    if (msg) msg.textContent = String(e instanceof Error ? e.message : e);
  }
}
