import { pageHeader, statCard, escapeHtml } from "../ui";
import { getProspects, saveProspects, getActiveProject, uid } from "../lib/store";
import type { Prospect, Stage } from "../lib/types";

const STAGES: Stage[] = ["new", "contacted", "replied", "won"];

export function renderOutreach(root: HTMLElement): void {
  const prospects = getProspects();
  const counts = Object.fromEntries(
    STAGES.map((s) => [s, prospects.filter((p) => p.status === s).length]),
  ) as Record<Stage, number>;

  const rows = prospects.length
    ? prospects
        .map(
          (p) => `<tr>
        <td><strong>${escapeHtml(p.site)}</strong></td>
        <td class="mono">${escapeHtml(p.contact || "—")}</td>
        <td>${escapeHtml(p.type)}</td>
        <td>${p.dr || "—"}</td>
        <td>
          <select class="input input-sm stage-sel" data-id="${p.id}">
            ${STAGES.map((s) => `<option value="${s}" ${s === p.status ? "selected" : ""}>${s}</option>`).join("")}
          </select>
        </td>
        <td><a href="#" class="pr-del" data-id="${p.id}">remove</a></td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="6" class="empty">No prospects yet — add your first outreach target below.</td></tr>`;

  root.innerHTML = `
    ${pageHeader("Outreach CRM", `White-hat link building for ${escapeHtml(getActiveProject().domain)}: track prospects from first contact to earned link.`)}
    <div class="stat-grid">
      ${STAGES.map((s) =>
        statCard(s[0].toUpperCase() + s.slice(1), counts[s], "", s === "won" ? "#18a957" : "#207de9"),
      ).join("")}
    </div>
    <div class="card">
      <div class="form-row" style="margin-bottom:14px">
        <input id="pr-site" class="input grow" placeholder="Prospect domain (e.g. example.com)" />
        <input id="pr-contact" class="input input-sm" placeholder="Contact email" style="max-width:200px" />
        <input id="pr-type" class="input input-sm" placeholder="Type" value="Guest post" style="max-width:140px" />
        <button id="pr-btn" class="btn btn-primary">Add prospect</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Site</th><th>Contact</th><th>Type</th><th>DR</th><th>Stage</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;

  root.querySelectorAll<HTMLSelectElement>(".stage-sel").forEach((sel) =>
    sel.addEventListener("change", () => {
      const list = getProspects();
      const p = list.find((x) => x.id === sel.dataset.id);
      if (p) {
        p.status = sel.value as Stage;
        p.updatedAt = new Date().toISOString();
        saveProspects(list);
        renderOutreach(root);
      }
    }),
  );

  root.querySelectorAll<HTMLAnchorElement>(".pr-del").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      saveProspects(getProspects().filter((p) => p.id !== a.dataset.id));
      renderOutreach(root);
    }),
  );

  root.querySelector<HTMLButtonElement>("#pr-btn")?.addEventListener("click", () => {
    const site = root.querySelector<HTMLInputElement>("#pr-site")?.value.trim();
    const contact = root.querySelector<HTMLInputElement>("#pr-contact")?.value.trim() ?? "";
    const type = root.querySelector<HTMLInputElement>("#pr-type")?.value.trim() || "Guest post";
    if (!site) return;
    const prospect: Prospect = {
      id: uid(),
      projectId: getActiveProject().id,
      site,
      contact,
      type,
      dr: 0,
      status: "new",
      updatedAt: new Date().toISOString(),
    };
    const list = getProspects();
    list.unshift(prospect);
    saveProspects(list);
    renderOutreach(root);
  });
}
