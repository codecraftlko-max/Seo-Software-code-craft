import { pageHeader, infoBanner } from "../ui";
import { getSettings, saveSettings } from "../lib/store";
import { isTauri } from "../api";
import type { Settings } from "../lib/types";

interface Field {
  key: keyof Settings;
  label: string;
  hint: string;
}

const FIELDS: Field[] = [
  { key: "serperApiKey", label: "Serper.dev API key", hint: "For live Rank Tracker positions. Get one free at serper.dev." },
  { key: "backlinkApiKey", label: "Backlink API key", hint: "For Backlink Gap data (DataForSEO / Ahrefs / Majestic)." },
  { key: "smtp", label: "Outreach SMTP / email", hint: "For sending outreach from the CRM." },
];

export function renderSettings(root: HTMLElement): void {
  const settings = getSettings();
  const rows = FIELDS.map(
    (f) => `<div style="margin-bottom:16px">
      <label class="fld-label">${f.label}</label>
      <input class="input grow set-field" data-key="${f.key}" type="password" placeholder="Paste key…" value="${settings[f.key] ?? ""}" style="width:100%;max-width:520px" />
      <div class="form-hint">${f.hint}</div>
    </div>`,
  ).join("");
  root.innerHTML = `
    ${pageHeader("Settings", "Connect data sources and configure the suite. Keys are stored locally on this machine.")}
    ${infoBanner(
      isTauri
        ? "Running natively — API calls that need a secret key (SERP, backlinks) run in the Rust core so keys never touch a web page."
        : "Web preview — keys are saved in this browser. Native rank/backlink checks need the desktop build.",
    )}
    <div class="card" style="max-width:640px">
      ${rows}
      <button id="set-save" class="btn btn-primary">Save settings</button>
      <span id="set-msg" class="muted" style="margin-left:12px"></span>
    </div>
  `;
  root.querySelector<HTMLButtonElement>("#set-save")?.addEventListener("click", () => {
    const patch: Partial<Settings> = {};
    root.querySelectorAll<HTMLInputElement>(".set-field").forEach((inp) => {
      const key = inp.dataset.key as keyof Settings | undefined;
      if (key) patch[key] = inp.value;
    });
    saveSettings(patch);
    const msg = root.querySelector<HTMLElement>("#set-msg");
    if (msg) {
      msg.textContent = "Saved ✓";
      setTimeout(() => (msg.textContent = ""), 1800);
    }
  });
}
