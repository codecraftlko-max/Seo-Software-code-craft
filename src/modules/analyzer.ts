import { analyze, CorsError, type ContentScore } from "../api";
import { pageHeader, escapeHtml } from "../ui";
import { scoreColor } from "../lib/seoChecks";
import { saveAnalysis, getAnalyses, deleteAnalysis } from "../lib/store";
import type { SeoCheck } from "../lib/types";

const GROUPS: { key: SeoCheck["group"]; title: string }[] = [
  { key: "basic", title: "Basic SEO" },
  { key: "additional", title: "Additional" },
  { key: "title", title: "Title Readability" },
  { key: "readability", title: "Content Readability" },
];

let mode: "url" | "paste" = "url";
let last: ContentScore | null = null;

const SAMPLE = `<!doctype html><html><head>
<title>Best React Development Agency: 7 Proven Tips to Hire Experts</title>
<meta name="description" content="Looking for the best React development agency? Here are 7 proven tips to hire expert React developers who ship fast, scalable apps for your startup.">
</head><body><main>
<h1>Best React Development Agency</h1>
<p>Choosing the best React development agency is the difference between a product that ships
and one that stalls. In this guide we share how to evaluate a React development agency, what
to ask, and the red flags to avoid before you sign.</p>
<h2>Why a specialist React development agency matters</h2>
<p>A focused team brings reusable component libraries, testing discipline and performance
budgets. Read our <a href="/services/react">React services</a> and the official
<a href="https://react.dev">React documentation</a> for the fundamentals.</p>
<img src="/team.jpg" alt="React development agency team reviewing code">
<h2>7 tips to hire the right team</h2>
<p>Review portfolios, check Core Web Vitals on their shipped sites, and ask about state
management. A great React development agency will happily show real metrics. See our
<a href="/case-studies">case studies</a> for examples.</p>
<img src="/chart.png" alt="Performance chart">
<p>Budget for maintenance, not just the build — the best agencies stay with you post-launch.</p>
</main></body></html>`;

export function renderAnalyzer(root: HTMLElement): void {
  root.innerHTML = `
    ${pageHeader(
      "Content Analyzer",
      "Score any page against its focus keyword — the RankMath-style green-light checklist, computed locally.",
    )}
    <div class="card">
      <label class="fld-label">Focus keyword</label>
      <input id="an-kw" class="input grow" placeholder="e.g. react development agency" value="react development agency" style="width:100%" />
      <div class="tabs" style="margin-top:14px">
        <button class="tab ${mode === "url" ? "tab-on" : ""}" data-mode="url">By URL</button>
        <button class="tab ${mode === "paste" ? "tab-on" : ""}" data-mode="paste">Paste content</button>
      </div>
      <div id="an-url-pane" style="${mode === "url" ? "" : "display:none"}">
        <div class="form-row" style="margin-top:12px">
          <input id="an-url" class="input grow" type="url" placeholder="https://example.com/page" value="https://www.coodecraft.com/" />
          <button id="an-run" class="btn btn-primary">Analyze</button>
        </div>
        <div class="form-hint">In the browser preview, cross-origin pages are blocked by CORS — use <b>Paste content</b> or
          <a href="#" id="an-sample">try a sample page</a>. The native app fetches any URL directly.</div>
      </div>
      <div id="an-paste-pane" style="${mode === "paste" ? "" : "display:none"}">
        <textarea id="an-paste" class="input" placeholder="Paste the page's HTML or article text here…" style="width:100%;height:150px;margin-top:12px;resize:vertical"></textarea>
        <div class="form-row" style="margin-top:10px">
          <button id="an-run2" class="btn btn-primary">Analyze pasted content</button>
          <a href="#" id="an-sample2" class="muted" style="align-self:center">load sample</a>
        </div>
      </div>
    </div>
    <div id="an-output"></div>
    <div id="an-recent"></div>
  `;

  root.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) =>
    t.addEventListener("click", () => {
      mode = (t.dataset.mode as "url" | "paste") ?? "url";
      renderAnalyzer(root);
      if (last) renderScore(root, last);
    }),
  );
  root.querySelector("#an-run")?.addEventListener("click", () => run(root));
  root.querySelector("#an-run2")?.addEventListener("click", () => run(root));
  root.querySelector("#an-sample")?.addEventListener("click", (e) => {
    e.preventDefault();
    mode = "paste";
    renderAnalyzer(root);
    const ta = root.querySelector<HTMLTextAreaElement>("#an-paste");
    if (ta) ta.value = SAMPLE;
    run(root);
  });
  root.querySelector("#an-sample2")?.addEventListener("click", (e) => {
    e.preventDefault();
    const ta = root.querySelector<HTMLTextAreaElement>("#an-paste");
    if (ta) ta.value = SAMPLE;
    run(root);
  });

  renderRecent(root);
  if (last) renderScore(root, last);
}

async function run(root: HTMLElement): Promise<void> {
  const kw = root.querySelector<HTMLInputElement>("#an-kw")?.value.trim() ?? "";
  const url = root.querySelector<HTMLInputElement>("#an-url")?.value.trim() ?? "";
  const pasted = root.querySelector<HTMLTextAreaElement>("#an-paste")?.value ?? "";
  const out = root.querySelector<HTMLElement>("#an-output");
  if (!out) return;

  if (!kw) {
    out.innerHTML = `<div class="alert alert-error">Enter a focus keyword first.</div>`;
    return;
  }
  if (mode === "url" && !url) {
    out.innerHTML = `<div class="alert alert-error">Enter a URL to analyze.</div>`;
    return;
  }
  if (mode === "paste" && !pasted.trim()) {
    out.innerHTML = `<div class="alert alert-error">Paste some content to analyze.</div>`;
    return;
  }

  out.innerHTML = `<div class="loading"><div class="spinner"></div><span>Analyzing…</span></div>`;
  try {
    const score = await analyze({ url, focusKeyword: kw, pastedContent: mode === "paste" ? pasted : "" });
    last = score;
    renderScore(root, score);
  } catch (e) {
    if (e instanceof CorsError) {
      out.innerHTML = `<div class="alert alert-error">That page can't be fetched from the browser (CORS).
        Switch to <b>Paste content</b> and paste the page source, or run the native app.</div>`;
    } else {
      out.innerHTML = `<div class="alert alert-error">Analysis failed: ${escapeHtml(String(e))}</div>`;
    }
  }
}

function statusIcon(s: SeoCheck["status"]): string {
  if (s === "good") return `<span class="ck ck-good">✓</span>`;
  if (s === "ok") return `<span class="ck ck-ok">!</span>`;
  return `<span class="ck ck-bad">✕</span>`;
}

function renderScore(root: HTMLElement, r: ContentScore): void {
  const out = root.querySelector<HTMLElement>("#an-output");
  if (!out) return;
  const color = scoreColor(r.score);
  const good = r.checks.filter((c) => c.status === "good").length;

  const groupsHtml = GROUPS.map((g) => {
    const items = r.checks.filter((c) => c.group === g.key);
    if (!items.length) return "";
    const goodN = items.filter((c) => c.status === "good").length;
    const rows = items
      .map(
        (c) => `<li class="ck-row ck-${c.status}">
          ${statusIcon(c.status)}
          <span class="ck-label">${escapeHtml(c.label)}</span>
          ${c.detail ? `<span class="ck-detail">${escapeHtml(c.detail)}</span>` : ""}
        </li>`,
      )
      .join("");
    return `<div class="ck-group">
      <div class="ck-group-head"><h3>${g.title}</h3><span class="muted">${goodN}/${items.length}</span></div>
      <ul class="ck-list">${rows}</ul>
    </div>`;
  }).join("");

  out.innerHTML = `
    <div class="card score-card">
      <div class="score-ring" style="background:conic-gradient(${color} ${r.score * 3.6}deg, #eef2f7 0)">
        <div class="score-inner"><div class="score-num" style="color:${color}">${r.score}</div><div class="score-of">/100</div></div>
      </div>
      <div class="score-meta">
        <div class="score-grade" style="color:${color}">${escapeHtml(r.grade)}</div>
        <div class="muted">Focus keyword: <b>${escapeHtml(r.focusKeyword)}</b></div>
        <div class="score-stats">
          <span><b>${r.stats.wordCount}</b> words</span>
          <span><b>${r.stats.keywordDensity}%</b> density</span>
          <span><b>${r.stats.internalLinks}</b> internal · <b>${r.stats.externalLinks}</b> external links</span>
          <span><b>${r.stats.images}</b> images</span>
          <span><b>${r.stats.readingTimeMin}</b> min read</span>
        </div>
        <div style="margin-top:12px">
          <button id="an-save" class="btn btn-sm btn-primary">Save analysis</button>
          <span id="an-saved" class="muted" style="margin-left:10px"></span>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h2>Checklist</h2><span class="muted">${good}/${r.checks.length} passing${r.usingMock ? " · sample data" : ""}</span></div>
      <div class="ck-groups">${groupsHtml}</div>
    </div>
  `;

  out.querySelector("#an-save")?.addEventListener("click", () => {
    saveAnalysis(r);
    const m = out.querySelector<HTMLElement>("#an-saved");
    if (m) {
      m.textContent = "Saved ✓";
      setTimeout(() => (m.textContent = ""), 1600);
    }
    renderRecent(root);
  });
}

function renderRecent(root: HTMLElement): void {
  const wrap = root.querySelector<HTMLElement>("#an-recent");
  if (!wrap) return;
  const items = getAnalyses();
  if (!items.length) {
    wrap.innerHTML = "";
    return;
  }
  const rows = items
    .map(
      (a) => `<tr>
        <td><span class="dot" style="background:${scoreColor(a.score)}"></span><b>${a.score}</b></td>
        <td>${escapeHtml(a.focusKeyword)}</td>
        <td class="truncate mono">${escapeHtml(a.url)}</td>
        <td class="muted">${new Date(a.createdAt).toLocaleDateString()}</td>
        <td><a href="#" class="del-an" data-id="${a.id}">remove</a></td>
      </tr>`,
    )
    .join("");
  wrap.innerHTML = `
    <div class="card">
      <div class="card-head"><h2>Recent analyses</h2><span class="muted">saved locally for this project</span></div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Score</th><th>Keyword</th><th>URL</th><th>Date</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>`;
  wrap.querySelectorAll<HTMLAnchorElement>(".del-an").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      if (a.dataset.id) deleteAnalysis(a.dataset.id);
      renderRecent(root);
    }),
  );
}
