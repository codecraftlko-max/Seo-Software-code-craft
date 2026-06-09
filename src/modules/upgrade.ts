// In-app upgrade overlay: pick a plan, then pay by card or crypto. Triggered
// from the trial banner and the "trial ended" screen.

import { checkout, type Plan, type Method } from "../lib/billing";
import { escapeHtml } from "../ui";

interface PlanCard {
  id: Plan;
  name: string;
  price: string;
  sub: string;
  features: string[];
  popular?: boolean;
}

const PLANS: PlanCard[] = [
  { id: "pro", name: "Pro", price: "$29", sub: "/mo", popular: true, features: ["Up to 10 projects", "All 5 modules", "Live rank & backlink data"] },
  { id: "agency", name: "Agency", price: "$79", sub: "/mo", features: ["Unlimited projects", "White-label reports", "Team seats"] },
  { id: "lifetime", name: "Lifetime", price: "$399", sub: " once", features: ["Desktop license forever", "All modules", "Free updates"] },
];

export function renderUpgrade(): void {
  document.getElementById("upgrade-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "upgrade-overlay";
  overlay.setAttribute(
    "style",
    "position:fixed;inset:0;z-index:1000;background:rgba(15,30,54,.55);display:grid;place-items:center;padding:24px;overflow:auto",
  );
  overlay.innerHTML = `
    <div class="card" style="max-width:880px;width:100%;margin:0">
      <div class="card-head"><h2>Upgrade your plan</h2><a href="#" id="up-close" class="muted">✕ Close</a></div>
      <div id="up-msg" class="alert alert-error" style="display:none;margin-bottom:14px"></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">
        ${PLANS.map(
          (p) => `
          <div class="card" style="margin:0;${p.popular ? "border:2px solid var(--cc-blue)" : ""}">
            <h3 style="margin:0 0 2px">${p.name}</h3>
            <div style="font-size:30px;font-weight:800">${p.price}<span class="muted" style="font-size:14px;font-weight:500">${p.sub}</span></div>
            <ul style="list-style:none;padding:0;margin:12px 0 16px;display:flex;flex-direction:column;gap:7px;font-size:13px">
              ${p.features.map((f) => `<li>✓ ${escapeHtml(f)}</li>`).join("")}
            </ul>
            <button class="btn btn-primary pay-card" data-plan="${p.id}" style="width:100%;justify-content:center;margin-bottom:8px">Pay with card</button>
            <button class="btn pay-crypto" data-plan="${p.id}" style="width:100%;justify-content:center">Pay with crypto</button>
          </div>`,
        ).join("")}
      </div>
      <p class="muted" style="text-align:center;margin:14px 0 0;font-size:12px">Cards secured by Stripe · crypto by Coinbase Commerce · cancel anytime.</p>
    </div>`;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.querySelector("#up-close")?.addEventListener("click", (e) => {
    e.preventDefault();
    close();
  });
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });

  const showMsg = (m: string) => {
    const el = overlay.querySelector<HTMLElement>("#up-msg");
    if (el) {
      el.textContent = m;
      el.style.display = "block";
    }
  };
  const pay = async (plan: Plan, method: Method, btn: HTMLButtonElement) => {
    const label = btn.textContent || "";
    btn.disabled = true;
    btn.textContent = "Starting checkout…";
    try {
      await checkout(plan, method);
    } catch (e) {
      showMsg(e instanceof Error ? e.message : String(e));
      btn.disabled = false;
      btn.textContent = label;
    }
  };
  overlay
    .querySelectorAll<HTMLButtonElement>(".pay-card")
    .forEach((b) => b.addEventListener("click", () => pay(b.dataset.plan as Plan, "card", b)));
  overlay
    .querySelectorAll<HTMLButtonElement>(".pay-crypto")
    .forEach((b) => b.addEventListener("click", () => pay(b.dataset.plan as Plan, "crypto", b)));
}
