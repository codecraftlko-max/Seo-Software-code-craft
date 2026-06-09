import { pageHeader, statCard } from "../ui";
import { getActiveProject, getKeywords, getAnalyses, getAudits, getProspects } from "../lib/store";
import { scoreColor } from "../lib/seoChecks";

const MODULES = [
  { route: "/analyzer", title: "Content Analyzer", desc: "Score a page against its focus keyword — the green-light checklist.", ic: `<svg viewBox="0 0 24 24"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>` },
  { route: "/auditor", title: "Site Auditor", desc: "Crawl a site and surface technical SEO issues.", ic: `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>` },
  { route: "/rank", title: "Rank Tracker", desc: "Track keyword positions over time, by location.", ic: `<svg viewBox="0 0 24 24"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>` },
  { route: "/backlinks", title: "Backlink Gap", desc: "Monitor your links and find competitors' links to earn.", ic: `<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>` },
  { route: "/outreach", title: "Outreach CRM", desc: "White-hat link building — prospects, emails, replies.", ic: `<svg viewBox="0 0 24 24"><path d="M4 4h16v12H8l-4 4z"/></svg>` },
];

export function renderDashboard(root: HTMLElement): void {
  const project = getActiveProject();
  const keywords = getKeywords();
  const analyses = getAnalyses();
  const audits = getAudits();
  const prospects = getProspects();

  const avgScore = analyses.length
    ? Math.round(analyses.reduce((s, a) => s + a.score, 0) / analyses.length)
    : 0;
  const lastAudit = audits[0];
  const lastCritical = lastAudit ? lastAudit.issues.filter((i) => i.severity === "critical").length : 0;
  const openOutreach = prospects.filter((p) => p.status !== "won").length;
  const replied = prospects.filter((p) => p.status === "replied").length;

  root.innerHTML = `
    ${pageHeader("Dashboard", `SEO command center for ${project.name} (${project.domain}) — fast, white-hat, sustainable.`)}
    <div class="stat-grid">
      ${statCard("Tracked keywords", keywords.length, keywords.length ? "in this project" : "add some")}
      ${statCard(
        "Avg. content score",
        analyses.length ? String(avgScore) : "—",
        analyses.length ? `${analyses.length} analyzed` : "run the analyzer",
        analyses.length ? scoreColor(avgScore) : "",
      )}
      ${statCard("Audits run", audits.length, lastAudit ? `${lastCritical} critical last run` : "none yet", lastCritical ? "#e5484d" : "")}
      ${statCard("Open outreach", openOutreach, `${replied} replied`, "#207de9")}
    </div>
    <div class="card">
      <div class="card-head"><h2>Modules</h2><span class="muted">Pick a tool to get started</span></div>
      <div class="mod-grid">
        ${MODULES.map(
          (m) => `<a class="mod-card" href="#${m.route}">
            <div class="mod-ic">${m.ic}</div>
            <h3>${m.title}</h3>
            <p>${m.desc}</p>
          </a>`,
        ).join("")}
      </div>
    </div>
  `;
}
