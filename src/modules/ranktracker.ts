import { pageHeader, statCard, escapeHtml, infoBanner } from "../ui";
import { checkRankings } from "../api";
import { getKeywords, saveKeywords, getActiveProject, getSettings, uid } from "../lib/store";
import type { Keyword } from "../lib/types";

function currentPos(k: Keyword): number {
  return k.history.length ? k.history[k.history.length - 1].pos : 0;
}
function prevPos(k: Keyword): number {
  return k.history.length > 1 ? k.history[k.history.length - 2].pos : currentPos(k);
}

function trend(k: Keyword): string {
  const pos = currentPos(k);
  const prev = prevPos(k);
  if (!pos) return `<span class="badge badge-flat">—</span>`;
  const delta = prev - pos; // positive = improved (lower number is better)
  if (delta > 0) return `<span class="badge badge-up">▲ ${delta}</span>`;
  if (delta < 0) return `<span class="badge badge-down">▼ ${Math.abs(delta)}</span>`;
  return `<span class="badge badge-flat">—</span>`;
}

export function renderRankTracker(root: HTMLElement): void {
  const keywords = getKeywords();
  const project = getActiveProject();
  const ranked = keywords.filter((k) => currentPos(k) > 0);
  const avg = ranked.length
    ? (ranked.reduce((s, k) => s + currentPos(k), 0) / ranked.length).toFixed(1)
    : "—";
  const top10 = keywords.filter((k) => currentPos(k) > 0 && currentPos(k) <= 10).length;
  const improved = keywords.filter((k) => currentPos(k) > 0 && prevPos(k) > currentPos(k)).length;

  const rows = keywords.length
    ? keywords
        .map(
          (k) => `<tr>
        <td>${escapeHtml(k.term)}</td>
        <td><strong>${currentPos(k) || "—"}</strong></td>
        <td>${trend(k)}</td>
        <td>${k.volume ? k.volume.toLocaleString() : "—"}</td>
        <td class="mono">${escapeHtml(k.url || "—")}</td>
        <td><a href="#" class="kw-del" data-id="${k.id}">remove</a></td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="6" class="empty">No keywords yet — add one below to start tracking.</td></tr>`;

  root.innerHTML = `
    ${pageHeader("Rank Tracker", `Track keyword positions over time for ${escapeHtml(project.domain)}.`)}
    ${infoBanner(
      "Live SERP positions use the Serper.dev API in the native app. Add your key under <a href='#/settings'>Settings</a>, then “Check now”. Keywords you add are saved on this machine.",
    )}
    <div class="stat-grid">
      ${statCard("Keywords", keywords.length)}
      ${statCard("Avg. position", avg, "ranked only", "#207de9")}
      ${statCard("In top 10", top10, "of " + keywords.length, "#18a957")}
      ${statCard("Improved", improved, "since last check", "#18a957")}
    </div>
    <div class="card">
      <div class="form-row" style="margin-bottom:14px">
        <input id="kw-add" class="input grow" placeholder="Add a keyword to track…" />
        <input id="kw-url" class="input input-sm" placeholder="Target URL (optional)" style="max-width:200px" />
        <button id="kw-btn" class="btn btn-primary">Add keyword</button>
        <button id="kw-check" class="btn">Check now</button>
      </div>
      <span id="kw-msg" class="muted"></span>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Keyword</th><th>Position</th><th>Trend</th><th>Volume</th><th>Ranking URL</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;

  const input = root.querySelector<HTMLInputElement>("#kw-add");
  const urlInput = root.querySelector<HTMLInputElement>("#kw-url");

  root.querySelector<HTMLButtonElement>("#kw-btn")?.addEventListener("click", () => {
    const term = input?.value.trim();
    if (!term) return;
    const list = getKeywords();
    list.unshift({
      id: uid(),
      projectId: getActiveProject().id,
      term,
      url: urlInput?.value.trim() ?? "",
      volume: 0,
      location: "United States",
      history: [],
    });
    saveKeywords(list);
    renderRankTracker(root);
  });

  root.querySelectorAll<HTMLAnchorElement>(".kw-del").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      saveKeywords(getKeywords().filter((k) => k.id !== a.dataset.id));
      renderRankTracker(root);
    }),
  );

  root.querySelector<HTMLButtonElement>("#kw-check")?.addEventListener("click", () => checkNow(root));
}

async function checkNow(root: HTMLElement): Promise<void> {
  const msg = root.querySelector<HTMLElement>("#kw-msg");
  const keywords = getKeywords();
  if (!keywords.length) {
    if (msg) msg.textContent = "Add a keyword first.";
    return;
  }
  const project = getActiveProject();
  const { serperApiKey } = getSettings();
  if (msg) msg.textContent = "Checking positions…";
  try {
    const results = await checkRankings(project.domain, keywords.map((k) => k.term), serperApiKey);
    const byTerm = new Map(results.map((r) => [r.term.toLowerCase(), r]));
    const now = new Date().toISOString();
    for (const k of keywords) {
      const r = byTerm.get(k.term.toLowerCase());
      if (r) {
        k.history.push({ pos: r.position, at: now });
        if (r.url) k.url = r.url;
      }
    }
    saveKeywords(keywords);
    renderRankTracker(root);
  } catch (e) {
    if (msg) msg.textContent = String(e instanceof Error ? e.message : e);
  }
}
