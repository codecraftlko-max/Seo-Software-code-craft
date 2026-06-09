// Shared domain types for the Code Craft SEO Suite.

export type Severity = "critical" | "warning" | "notice";

export interface AuditIssue {
  url: string;
  type: string;
  severity: Severity;
  message: string;
}

export interface AuditResult {
  startUrl: string;
  pagesCrawled: number;
  durationMs: number;
  issues: AuditIssue[];
  usingMock?: boolean;
}

export interface Project {
  id: string;
  name: string;
  domain: string;
  createdAt: string;
}

export interface RankPoint {
  pos: number; // 0 = not found / unranked
  at: string; // ISO date
}

export interface Keyword {
  id: string;
  projectId: string;
  term: string;
  url: string;
  volume: number;
  location: string;
  history: RankPoint[];
}

export type Stage = "new" | "contacted" | "replied" | "won";

export interface Prospect {
  id: string;
  projectId: string;
  site: string;
  contact: string;
  type: string;
  dr: number;
  status: Stage;
  notes?: string;
  updatedAt: string;
}

export interface AuditRecord {
  id: string;
  projectId: string;
  startUrl: string;
  pagesCrawled: number;
  durationMs: number;
  issues: AuditIssue[];
  createdAt: string;
}

// ---- Content Analyzer (RankMath-style) ----

export type CheckStatus = "good" | "ok" | "bad";

export interface SeoCheck {
  id: string;
  group: "basic" | "additional" | "title" | "readability";
  label: string;
  status: CheckStatus;
  weight: number; // contribution to the score
  detail?: string;
}

export interface ContentScore {
  url: string;
  focusKeyword: string;
  score: number; // 0-100
  grade: string; // e.g. "Good", "Needs work"
  checks: SeoCheck[];
  stats: {
    titleLength: number;
    descLength: number;
    wordCount: number;
    keywordDensity: number; // %
    internalLinks: number;
    externalLinks: number;
    images: number;
    imagesMissingAlt: number;
    readingTimeMin: number;
  };
  usingMock?: boolean;
}

export interface SavedAnalysis extends ContentScore {
  id: string;
  projectId: string;
  createdAt: string;
}

export interface Settings {
  serperApiKey: string;
  backlinkApiKey: string;
  smtp: string;
}
