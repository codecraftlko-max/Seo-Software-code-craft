import "./styles.css";
import { startRouter, register } from "./router";
import { isTauri, isWeb } from "./api";
import { escapeHtml } from "./ui";
import { getProjects, getActiveProjectId, setActiveProjectId, onProjectChange } from "./lib/store";
import { renderDashboard } from "./modules/dashboard";
import { renderAnalyzer } from "./modules/analyzer";
import { renderAuditor } from "./modules/auditor";
import { renderRankTracker } from "./modules/ranktracker";
import { renderBacklinks } from "./modules/backlinks";
import { renderOutreach } from "./modules/outreach";
import { renderSettings } from "./modules/settings";
import { renderProjects } from "./modules/projects";
import { requireAuth } from "./modules/authgate";

const ICONS: Record<string, string> = {
  dashboard: `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,
  analyzer: `<svg viewBox="0 0 24 24"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>`,
  auditor: `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>`,
  rank: `<svg viewBox="0 0 24 24"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>`,
  backlinks: `<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>`,
  outreach: `<svg viewBox="0 0 24 24"><path d="M4 4h16v12H8l-4 4z"/></svg>`,
  settings: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.5-2.4 1a7 7 0 0 0-1.7-1l-.3-2.5h-4l-.3 2.5a7 7 0 0 0-1.7 1l-2.4-1-2 3.5 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.5 2.4-1a7 7 0 0 0 1.7 1l.3 2.5h4l.3-2.5a7 7 0 0 0 1.7-1l2.4 1 2-3.5-2-1.5a7 7 0 0 0 .1-1z"/></svg>`,
};

const NAV = [
  { route: "/", label: "Dashboard", icon: ICONS.dashboard },
  { route: "/analyzer", label: "Content Analyzer", icon: ICONS.analyzer },
  { route: "/auditor", label: "Site Auditor", icon: ICONS.auditor },
  { route: "/rank", label: "Rank Tracker", icon: ICONS.rank },
  { route: "/backlinks", label: "Backlink Gap", icon: ICONS.backlinks },
  { route: "/outreach", label: "Outreach CRM", icon: ICONS.outreach },
];

function buildShell(): void {
  const app = document.getElementById("app");
  if (!app) return;
  app.innerHTML = `
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-mark">CC</span>
        <div class="brand-text"><strong>Code Craft</strong><span>SEO Suite</span></div>
      </div>
      <nav class="nav">
        ${NAV.map(
          (n) =>
            `<a class="nav-item" data-route="${n.route}" href="#${n.route}"><span class="nav-ic">${n.icon}</span>${n.label}</a>`,
        ).join("")}
      </nav>
      <div class="sidebar-foot">
        <a class="nav-item" data-route="/settings" href="#/settings"><span class="nav-ic">${ICONS.settings}</span>Settings</a>
        <div class="env-badge ${isTauri ? "env-native" : "env-web"}">${isTauri ? "● Native (Tauri)" : "● Web preview"}</div>
      </div>
    </aside>
    <main class="main">
      <header class="topbar">
        <div class="search"><input placeholder="Search projects, keywords, domains…" /></div>
        <div class="topbar-actions">${projectSwitcherHtml()}</div>
      </header>
      <section id="content" class="content"></section>
    </main>
  `;
}

function projectSwitcherHtml(): string {
  const projects = getProjects();
  const active = getActiveProjectId();
  return `
    <select id="proj-select" class="proj-select" title="Active project">
      ${projects
        .map(
          (p) =>
            `<option value="${p.id}" ${p.id === active ? "selected" : ""}>${escapeHtml(p.name)} — ${escapeHtml(p.domain)}</option>`,
        )
        .join("")}
    </select>
    <a class="btn btn-sm" href="#/projects" title="Manage projects">Manage</a>
  `;
}

function wireProjectSwitcher(): void {
  const sel = document.getElementById("proj-select") as HTMLSelectElement | null;
  sel?.addEventListener("change", () => setActiveProjectId(sel.value));
}

function rerenderCurrentRoute(): void {
  window.dispatchEvent(new Event("hashchange"));
}

register("/", renderDashboard);
register("/analyzer", renderAnalyzer);
register("/auditor", renderAuditor);
register("/rank", renderRankTracker);
register("/backlinks", renderBacklinks);
register("/outreach", renderOutreach);
register("/settings", renderSettings);
register("/projects", renderProjects);

function startApp(): void {
  buildShell();
  wireProjectSwitcher();
  startRouter();

  // When the active project changes (from the switcher or the Projects page),
  // rebuild the switcher and re-render the current view against the new project.
  onProjectChange(() => {
    const actions = document.querySelector<HTMLElement>(".topbar-actions");
    if (actions) {
      actions.innerHTML = projectSwitcherHtml();
      wireProjectSwitcher();
    }
    rerenderCurrentRoute();
  });
}

// In the hosted web app, gate the dashboard behind sign-in + an active license.
// The desktop app and the dev preview boot straight in.
if (isWeb) {
  void requireAuth(startApp);
} else {
  startApp();
}
