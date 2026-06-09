import { audit, type AuditResult } from "../api";
import { pageHeader, statCard, severityBadge, escapeHtml, shorten } from "../ui";
import { saveAudit, getAudits, deleteAudit } from "../lib/store";
import type { AuditRecord } from "../lib/types";

let lastResult: AuditResult | null = null;

export function renderAuditor(root: HTMLElement): void {
  root.innerHTML = `
    ${pageHeader(
      "Site Auditor",
      "Crawl a site and surface technical SEO issues — broken links, missing meta, redirect chains, slow pages and more.",
    )}
    <div class="card">
      <div class="form-row">
        <input id="audit-url" class="input" type="url" placeholder="https://example.com" value="https://www.coodecraft.com" />
        <select id="audit-depth" class="input input-sm" title="Crawl depth">
          <option value="1">Depth 1</option>
          <option value="2" selected>Depth 2</option>
          <option value="3">Depth 3</option>
        </select>
        <input id="audit-limit" class="input input-sm" type="number" min="1" max="2000" value="100" title="Max pages" />
        <button id="audit-run" class="btn btn-primary">Run audit</button>
      </div>
      <div class="form-hint">Respects robots.txt and rate-limits requests — white-hat crawling only.</div>
    </div>
    <div id="audit-output"></div>
    <div id="audit-history"></div>
  `;
  root.querySelector<HTMLButtonElement>("#audit-run")?.addEventListener("click", () => runAudit(root));
  if (lastResult) renderResult(root, lastResult.startUrl, lastResult.issues, lastResult.pagesCrawled, lastResult.durationMs, lastResult.usingMock);
  renderHistory(root);
}

async function runAudit(root: HTMLElement): Promise<void> {
  const url = root.querySelector<HTMLInputElement>("#audit-url")?.value.trim() ?? "";
  const depth = parseInt(root.querySelector<HTMLSelectElement>("#audit-depth")?.value ?? "2", 10);
  const maxPages = parseInt(root.querySelector<HTMLInputElement>("#audit-limit")?.value ?? "100", 10);
  const out = root.querySelector<HTMLElement>("#audit-output");
  if (!out) return;
  if (!url) {
    out.innerHTML = `<div class="alert alert-error">Enter a URL to audit.</div>`;
    return;
  }
  out.innerHTML = `<div class="loading"><div class="spinner"></div><span>Crawling ${escapeHtml(url)} …</span></div>`;
  try {
    const result = await audit({ url, depth, maxPages });
    lastResult = result;
    saveAudit(result); // persist to history (per project)
    renderResult(root, result.startUrl, result.issues, result.pagesCrawled, result.durationMs, result.usingMock);
    renderHistory(root);
  } catch (e) {
    out.innerHTML = `<div class="alert alert-error">Audit failed: ${escapeHtml(String(e))}</div>`;
  }
}

function renderResult(
  root: HTMLElement,
  startUrl: string,
  issues: AuditResult["issues"],
  pagesCrawled: number,
  durationMs: number,
  usingMock?: boolean,
): void {
  const out = root.querySelector<HTMLElement>("#audit-output");
  if (!out) return;
  const counts: Record<string, number> = { critical: 0, warning: 0, notice: 0 };
  for (const i of issues) counts[i.severity] = (counts[i.severity] ?? 0) + 1;
  const rows = issues
    .map(
      (i) => `<tr>
        <td>${severityBadge(i.severity)}</td>
        <td class="mono">${escapeHtml(i.type)}</td>
        <td>${escapeHtml(i.message)}</td>
        <td class="truncate"><a href="${escapeHtml(i.url)}" title="${escapeHtml(i.url)}" target="_blank" rel="noreferrer">${escapeHtml(shorten(i.url))}</a></td>
      </tr>`,
    )
    .join("");
  out.innerHTML = `
    <div class="stat-grid">
      ${statCard("Pages crawled", pagesCrawled)}
      ${statCard("Critical", counts.critical, "must fix", "#e5484d")}
      ${statCard("Warnings", counts.warning, "should fix", "#f5a623")}
      ${statCard("Notices", counts.notice, "review", "#207de9")}
      ${statCard("Crawl time", (durationMs / 1000).toFixed(1) + "s")}
    </div>
    <div class="card">
      <div class="card-head">
        <h2>Issues (${issues.length})</h2>
        <span class="muted">${usingMock ? "Sample data — the live crawler runs in the native build" : "Live crawl"}</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Severity</th><th>Type</th><th>Issue</th><th>URL</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="4" class="empty">No issues found 🎉</td></tr>`}</tbody>
        </table>
      </div>
    </div>
  `;
}

function renderHistory(root: HTMLElement): void {
  const wrap = root.querySelector<HTMLElement>("#audit-history");
  if (!wrap) return;
  const audits = getAudits();
  if (!audits.length) {
    wrap.innerHTML = "";
    return;
  }
  const rows = audits
    .map((a) => {
      const c = a.issues.filter((i) => i.severity === "critical").length;
      const w = a.issues.filter((i) => i.severity === "warning").length;
      const n = a.issues.filter((i) => i.severity === "notice").length;
      return `<tr>
        <td class="muted">${new Date(a.createdAt).toLocaleString()}</td>
        <td class="truncate mono">${escapeHtml(a.startUrl)}</td>
        <td>${a.pagesCrawled}</td>
        <td><span class="badge badge-critical">${c}</span> <span class="badge badge-warning">${w}</span> <span class="badge badge-notice">${n}</span></td>
        <td><a href="#" class="au-view" data-id="${a.id}">view</a> · <a href="#" class="au-del" data-id="${a.id}">remove</a></td>
      </tr>`;
    })
    .join("");
  wrap.innerHTML = `
    <div class="card">
      <div class="card-head"><h2>Audit history</h2><span class="muted">last ${audits.length}, saved locally</span></div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>When</th><th>Start URL</th><th>Pages</th><th>Issues (C/W/N)</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>`;

  wrap.querySelectorAll<HTMLAnchorElement>(".au-view").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const rec = getAudits().find((x) => x.id === a.dataset.id) as AuditRecord | undefined;
      if (rec) {
        renderResult(root, rec.startUrl, rec.issues, rec.pagesCrawled, rec.durationMs, false);
        root.querySelector("#audit-output")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }),
  );
  wrap.querySelectorAll<HTMLAnchorElement>(".au-del").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      if (a.dataset.id) deleteAudit(a.dataset.id);
      renderHistory(root);
    }),
  );
}
