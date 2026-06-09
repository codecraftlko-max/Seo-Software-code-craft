// Small render helpers shared across module views.

export function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string),
  );
}

export function pageHeader(title: string, subtitle: string, right = ""): string {
  return `<div class="page-head">
    <div><h1>${escapeHtml(title)}</h1><p class="muted">${escapeHtml(subtitle)}</p></div>
    <div>${right}</div>
  </div>`;
}

export function statCard(label: string, value: string | number, sub = "", accent = ""): string {
  const style = accent ? ` style="color:${accent}"` : "";
  return `<div class="stat-card">
    <div class="stat-value"${style}>${value}</div>
    <div class="stat-label">${escapeHtml(label)}</div>
    ${sub ? `<div class="stat-sub">${escapeHtml(sub)}</div>` : ""}
  </div>`;
}

export function severityBadge(sev: string): string {
  const cls = sev === "critical" ? "badge-critical" : sev === "warning" ? "badge-warning" : "badge-notice";
  return `<span class="badge ${cls}">${escapeHtml(sev)}</span>`;
}

export function infoBanner(text: string): string {
  return `<div class="banner">
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/></svg>
    <span>${text}</span>
  </div>`;
}

export function shorten(s: string, n = 48): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
