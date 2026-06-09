// Auth gate for the hosted web app: shows a sign-in / sign-up screen, then the
// dashboard with a trial banner — or a "trial ended" screen when the 10-day
// trial is up. Reuses the suite's existing card/input/button styles.

import { register, login, fetchSession, logout, type Session } from "../lib/auth";
import { escapeHtml } from "../ui";
import { renderUpgrade } from "./upgrade";

export async function requireAuth(onAuthed: () => void): Promise<void> {
  let session: Session | null = null;
  try {
    session = await fetchSession();
  } catch {
    session = null;
  }
  if (session && session.license.status === "active") {
    onAuthed();
    mountTrialBar(session);
    return;
  }
  if (session && session.license.status === "expired") {
    renderExpired(session);
    return;
  }
  renderAuthScreen(onAuthed, "register");
}

function renderAuthScreen(onAuthed: () => void, mode: "login" | "register"): void {
  const app = document.getElementById("app");
  if (!app) return;
  const isReg = mode === "register";
  app.innerHTML = `
    <div style="min-height:100vh;width:100%;display:grid;place-items:center;background:var(--bg);padding:24px">
      <div class="card" style="width:100%;max-width:400px;margin:0">
        <div style="display:flex;justify-content:center;margin-bottom:10px">
          <span class="brand-mark" style="width:46px;height:46px;font-size:18px">CC</span>
        </div>
        <h1 style="text-align:center;font-size:21px;margin:0 0 4px">${isReg ? "Start your free trial" : "Welcome back"}</h1>
        <p class="muted" style="text-align:center;margin:0 0 18px">${isReg ? "10 days, every feature — no credit card." : "Sign in to your Code Craft SEO Suite."}</p>
        <div id="auth-err" class="alert alert-error" style="display:none;margin-top:0;margin-bottom:14px"></div>
        <label style="display:block;font-weight:600;margin-bottom:6px;font-size:13px">Email</label>
        <input id="auth-email" class="input" type="email" autocomplete="email" placeholder="you@company.com" style="width:100%;margin-bottom:12px" />
        <label style="display:block;font-weight:600;margin-bottom:6px;font-size:13px">Password</label>
        <input id="auth-pass" class="input" type="password" autocomplete="${isReg ? "new-password" : "current-password"}" placeholder="At least 6 characters" style="width:100%;margin-bottom:16px" />
        <button id="auth-submit" class="btn btn-primary" style="width:100%;justify-content:center">${isReg ? "Create account & start trial" : "Sign in"}</button>
        <p class="muted" style="text-align:center;margin:14px 0 0;font-size:13px">
          ${isReg ? "Already have an account?" : "New to Code Craft?"}
          <a href="#" id="auth-switch">${isReg ? "Sign in" : "Create one"}</a>
        </p>
      </div>
    </div>
  `;

  const errEl = document.getElementById("auth-err");
  const showErr = (m: string) => {
    if (errEl) {
      errEl.textContent = m;
      errEl.style.display = "block";
    }
  };
  const submit = async () => {
    const email = (document.getElementById("auth-email") as HTMLInputElement | null)?.value.trim() || "";
    const password = (document.getElementById("auth-pass") as HTMLInputElement | null)?.value || "";
    const btn = document.getElementById("auth-submit") as HTMLButtonElement | null;
    if (errEl) errEl.style.display = "none";
    if (!email || !password) return showErr("Enter your email and password.");
    if (btn) {
      btn.disabled = true;
      btn.textContent = isReg ? "Creating account…" : "Signing in…";
    }
    try {
      const session = isReg ? await register(email, password) : await login(email, password);
      onAuthed();
      mountTrialBar(session);
    } catch (e) {
      showErr(e instanceof Error ? e.message : String(e));
      if (btn) {
        btn.disabled = false;
        btn.textContent = isReg ? "Create account & start trial" : "Sign in";
      }
    }
  };

  document.getElementById("auth-submit")?.addEventListener("click", submit);
  document.getElementById("auth-pass")?.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") void submit();
  });
  document.getElementById("auth-switch")?.addEventListener("click", (e) => {
    e.preventDefault();
    renderAuthScreen(onAuthed, isReg ? "login" : "register");
  });
}

function mountTrialBar(session: Session): void {
  const main = document.querySelector(".main");
  if (!main) return;
  const lic = session.license;
  const left =
    lic.plan === "trial"
      ? `<span>⏳ <strong>Free trial</strong> — ${lic.daysLeft} day${lic.daysLeft === 1 ? "" : "s"} left</span>
         <a href="#" id="trial-upgrade" class="btn btn-sm btn-primary" style="padding:5px 12px">Upgrade</a>`
      : `<span>✓ <strong>${escapeHtml(lic.plan)}</strong> plan</span>`;
  const bar = document.createElement("div");
  bar.className = "trial-bar";
  bar.setAttribute(
    "style",
    "display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 24px;background:var(--cc-blue-50);border-bottom:1px solid var(--cc-blue-100);font-size:13px;color:var(--cc-blue-dark)",
  );
  bar.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px">${left}</div>
    <div style="display:flex;align-items:center;gap:12px">
      <span class="muted" style="font-size:12px">${escapeHtml(session.user.email)}</span>
      <a href="#" id="logout-link">Sign out</a>
    </div>`;
  main.insertBefore(bar, main.firstChild);
  document.getElementById("trial-upgrade")?.addEventListener("click", (e) => {
    e.preventDefault();
    renderUpgrade();
  });
  document.getElementById("logout-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    logout();
  });
}

function renderExpired(session: Session): void {
  const app = document.getElementById("app");
  if (!app) return;
  app.innerHTML = `
    <div style="min-height:100vh;width:100%;display:grid;place-items:center;background:var(--bg);padding:24px">
      <div class="card" style="width:100%;max-width:440px;margin:0;text-align:center">
        <div style="display:flex;justify-content:center;margin-bottom:10px"><span class="brand-mark" style="width:46px;height:46px;font-size:18px">CC</span></div>
        <h1 style="font-size:22px;margin:0 0 6px">Your free trial has ended</h1>
        <p class="muted" style="margin:0 0 18px">Thanks for trying the Code Craft SEO Suite. Upgrade to keep your projects, audits, and rankings.</p>
        <a href="#" id="exp-upgrade" class="btn btn-primary" style="width:100%;justify-content:center;margin-bottom:12px">See plans &amp; upgrade</a>
        <a href="#" id="logout-link" class="muted" style="font-size:13px">Sign out (${escapeHtml(session.user.email)})</a>
      </div>
    </div>
  `;
  document.getElementById("exp-upgrade")?.addEventListener("click", (e) => {
    e.preventDefault();
    renderUpgrade();
  });
  document.getElementById("logout-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    logout();
  });
}
