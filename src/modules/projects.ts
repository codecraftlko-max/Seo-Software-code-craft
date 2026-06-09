import { pageHeader, escapeHtml } from "../ui";
import {
  getProjects,
  addProject,
  deleteProject,
  getActiveProjectId,
  setActiveProjectId,
  getKeywords,
  getProspects,
  getAudits,
  getAnalyses,
} from "../lib/store";

export function renderProjects(root: HTMLElement): void {
  const projects = getProjects();
  const activeId = getActiveProjectId();
  const rows = projects
    .map((p) => {
      const active = p.id === activeId;
      return `<tr>
        <td>
          ${active ? `<span class="badge badge-up">active</span>` : ""}
          <strong>${escapeHtml(p.name)}</strong>
        </td>
        <td class="mono">${escapeHtml(p.domain)}</td>
        <td>${getKeywords(p.id).length} kw · ${getAnalyses(p.id).length} analyses · ${getAudits(p.id).length} audits · ${getProspects(p.id).length} prospects</td>
        <td class="muted">${new Date(p.createdAt).toLocaleDateString()}</td>
        <td>
          ${active ? "" : `<a href="#" class="proj-use" data-id="${p.id}">switch</a> · `}
          <a href="#" class="proj-del" data-id="${p.id}">delete</a>
        </td>
      </tr>`;
    })
    .join("");

  root.innerHTML = `
    ${pageHeader("Projects", "Each project tracks its own keywords, analyses, audits and outreach. Switch the active project from the top bar.")}
    <div class="card" style="max-width:560px">
      <div class="card-head"><h2>New project</h2></div>
      <div style="margin-bottom:12px">
        <label class="fld-label">Name</label>
        <input id="np-name" class="input grow" placeholder="Acme Inc." style="width:100%" />
      </div>
      <div style="margin-bottom:14px">
        <label class="fld-label">Domain</label>
        <input id="np-domain" class="input grow" placeholder="acme.com" style="width:100%" />
      </div>
      <button id="np-add" class="btn btn-primary">Create project</button>
      <span id="np-msg" class="muted" style="margin-left:10px"></span>
    </div>
    <div class="card">
      <div class="card-head"><h2>All projects</h2><span class="muted">${projects.length} total</span></div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Project</th><th>Domain</th><th>Data</th><th>Created</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>
  `;

  root.querySelector<HTMLButtonElement>("#np-add")?.addEventListener("click", () => {
    const name = root.querySelector<HTMLInputElement>("#np-name")?.value.trim() ?? "";
    const domain = root.querySelector<HTMLInputElement>("#np-domain")?.value.trim() ?? "";
    const msg = root.querySelector<HTMLElement>("#np-msg");
    if (!name || !domain) {
      if (msg) msg.textContent = "Name and domain are required.";
      return;
    }
    addProject(name, domain);
    renderProjects(root);
  });

  root.querySelectorAll<HTMLAnchorElement>(".proj-use").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      if (a.dataset.id) setActiveProjectId(a.dataset.id);
      renderProjects(root);
    }),
  );

  root.querySelectorAll<HTMLAnchorElement>(".proj-del").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      if (a.dataset.id && confirm("Delete this project and all its data?")) {
        deleteProject(a.dataset.id);
        renderProjects(root);
      }
    }),
  );
}
