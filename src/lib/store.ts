// Persistent local store. Backed by localStorage, which the Tauri webview
// persists to disk across restarts — so this gives real persistence in BOTH
// the browser preview and the native app. Secrets that need OS-keychain
// strength and cross-origin fetches go through native Tauri commands instead.

import type {
  Project,
  Keyword,
  Prospect,
  AuditRecord,
  AuditResult,
  SavedAnalysis,
  ContentScore,
  Settings,
} from "./types";

const NS = "ccseo:";
const KEY_PROJECTS = NS + "projects";
const KEY_ACTIVE = NS + "activeProject";
const KEY_SETTINGS = NS + "settings";
const keyKeywords = (p: string) => `${NS}kw:${p}`;
const keyProspects = (p: string) => `${NS}pr:${p}`;
const keyAudits = (p: string) => `${NS}audit:${p}`;
const keyAnalyses = (p: string) => `${NS}analysis:${p}`;

export function uid(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function save<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / unavailable — non-fatal */
  }
}

function nowISO(): string {
  return new Date().toISOString();
}

// ---------- Projects ----------

const DEFAULT_PROJECT: Project = {
  id: "proj-default",
  name: "Code Craft",
  domain: "coodecraft.com",
  createdAt: nowISO(),
};

export function getProjects(): Project[] {
  const list = load<Project[]>(KEY_PROJECTS, []);
  if (list.length === 0) {
    save(KEY_PROJECTS, [DEFAULT_PROJECT]);
    return [DEFAULT_PROJECT];
  }
  return list;
}

export function addProject(name: string, domain: string): Project {
  const p: Project = { id: uid(), name, domain: normalizeDomain(domain), createdAt: nowISO() };
  const list = getProjects();
  list.push(p);
  save(KEY_PROJECTS, list);
  setActiveProjectId(p.id);
  return p;
}

export function deleteProject(id: string): void {
  let list = getProjects().filter((p) => p.id !== id);
  if (list.length === 0) list = [DEFAULT_PROJECT];
  save(KEY_PROJECTS, list);
  localStorage.removeItem(keyKeywords(id));
  localStorage.removeItem(keyProspects(id));
  localStorage.removeItem(keyAudits(id));
  localStorage.removeItem(keyAnalyses(id));
  if (load<string>(KEY_ACTIVE, "") === id) save(KEY_ACTIVE, list[0].id);
  emitProjectChange(); // any project mutation refreshes the switcher + view
}

export function getActiveProjectId(): string {
  const id = load<string>(KEY_ACTIVE, "");
  const projects = getProjects();
  if (id && projects.some((p) => p.id === id)) return id;
  const first = projects[0].id;
  save(KEY_ACTIVE, first);
  return first;
}

export function setActiveProjectId(id: string): void {
  save(KEY_ACTIVE, id);
  emitProjectChange();
}

export function getActiveProject(): Project {
  const id = getActiveProjectId();
  return getProjects().find((p) => p.id === id) ?? DEFAULT_PROJECT;
}

function normalizeDomain(d: string): string {
  return d
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./i, "");
}

// ---------- Keywords ----------

export function getKeywords(projectId = getActiveProjectId()): Keyword[] {
  return load<Keyword[]>(keyKeywords(projectId), []);
}

export function saveKeywords(list: Keyword[], projectId = getActiveProjectId()): void {
  save(keyKeywords(projectId), list);
}

// ---------- Prospects ----------

export function getProspects(projectId = getActiveProjectId()): Prospect[] {
  return load<Prospect[]>(keyProspects(projectId), []);
}

export function saveProspects(list: Prospect[], projectId = getActiveProjectId()): void {
  save(keyProspects(projectId), list);
}

// ---------- Audits ----------

export function getAudits(projectId = getActiveProjectId()): AuditRecord[] {
  return load<AuditRecord[]>(keyAudits(projectId), []);
}

export function saveAudit(result: AuditResult, projectId = getActiveProjectId()): AuditRecord {
  const rec: AuditRecord = {
    id: uid(),
    projectId,
    startUrl: result.startUrl,
    pagesCrawled: result.pagesCrawled,
    durationMs: result.durationMs,
    issues: result.issues,
    createdAt: nowISO(),
  };
  const list = getAudits(projectId);
  list.unshift(rec);
  save(keyAudits(projectId), list.slice(0, 50)); // keep last 50
  return rec;
}

export function deleteAudit(id: string, projectId = getActiveProjectId()): void {
  save(keyAudits(projectId), getAudits(projectId).filter((a) => a.id !== id));
}

// ---------- Saved analyses ----------

export function getAnalyses(projectId = getActiveProjectId()): SavedAnalysis[] {
  return load<SavedAnalysis[]>(keyAnalyses(projectId), []);
}

export function saveAnalysis(score: ContentScore, projectId = getActiveProjectId()): SavedAnalysis {
  const rec: SavedAnalysis = { ...score, id: uid(), projectId, createdAt: nowISO() };
  const list = getAnalyses(projectId);
  list.unshift(rec);
  save(keyAnalyses(projectId), list.slice(0, 50));
  return rec;
}

export function deleteAnalysis(id: string, projectId = getActiveProjectId()): void {
  save(keyAnalyses(projectId), getAnalyses(projectId).filter((a) => a.id !== id));
}

// ---------- Settings ----------

const DEFAULT_SETTINGS: Settings = { serperApiKey: "", backlinkApiKey: "", smtp: "" };

export function getSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...load<Partial<Settings>>(KEY_SETTINGS, {}) };
}

export function saveSettings(s: Partial<Settings>): void {
  save(KEY_SETTINGS, { ...getSettings(), ...s });
}

// ---------- Project-change events ----------

type Listener = () => void;
const listeners = new Set<Listener>();

export function onProjectChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emitProjectChange(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore listener errors */
    }
  });
}
