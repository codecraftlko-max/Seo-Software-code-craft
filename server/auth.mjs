// Accounts + 10-day trial licensing for the web app.
// A small, dependency-free auth layer: scrypt-hashed passwords, bearer tokens,
// and a JSON-file user store. On signup each account gets a 10-day trial; the
// license endpoint reports plan/status/days-left. Swap the JSON store for a real
// database (and add Stripe for paid plans) when you go to production scale.

import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const STORE = path.join(DATA_DIR, "users.json");
const TRIAL_DAYS = 10;
const DAY = 86_400_000;
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
const isAdminEmail = (email) => ADMIN_EMAILS.includes(String(email).toLowerCase());

function load() {
  try {
    return JSON.parse(fs.readFileSync(STORE, "utf8"));
  } catch {
    return { users: [] };
  }
}
function save(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE, JSON.stringify(db, null, 2));
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  const computed = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(computed);
  const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function licenseFor(user) {
  const now = Date.now();
  if (user.plan && user.plan !== "trial") {
    return { plan: user.plan, status: "active", daysLeft: null, trialEndsAt: null };
  }
  const daysLeft = Math.max(0, Math.ceil((user.trialEnds - now) / DAY));
  return {
    plan: "trial",
    status: now < user.trialEnds ? "active" : "expired",
    daysLeft,
    trialEndsAt: new Date(user.trialEnds).toISOString(),
  };
}

const publicUser = (u) => ({ email: u.email, createdAt: u.createdAt, isAdmin: !!u.isAdmin });

// Helpers used by the billing layer.
export function userFromToken(token) {
  const db = load();
  return db.users.find((u) => u.token === token) || null;
}
export function setUserPlan(userId, plan) {
  const db = load();
  const u = db.users.find((x) => x.id === userId);
  if (!u) return false;
  u.plan = plan;
  save(db);
  return true;
}

// ---- Admin helpers ----
function adminUserView(u) {
  const lic = licenseFor(u);
  return {
    id: u.id,
    email: u.email,
    plan: u.plan,
    isAdmin: !!u.isAdmin,
    createdAt: u.createdAt,
    status: lic.status,
    daysLeft: lic.daysLeft,
    trialEndsAt: lic.trialEndsAt,
  };
}

export function listUsers() {
  return load().users.map(adminUserView);
}

export function adminStats() {
  const db = load();
  const price = { pro: 29, agency: 79 };
  const byPlan = {};
  let trialsActive = 0;
  let trialsExpired = 0;
  let paid = 0;
  let mrr = 0;
  for (const u of db.users) {
    const lic = licenseFor(u);
    byPlan[lic.plan] = (byPlan[lic.plan] || 0) + 1;
    if (lic.plan === "trial") {
      lic.status === "active" ? trialsActive++ : trialsExpired++;
    } else if (u.plan !== "free") {
      paid++;
      mrr += price[u.plan] || 0;
    }
  }
  return { totalUsers: db.users.length, trialsActive, trialsExpired, paid, mrrEstimate: mrr, byPlan };
}

export function adminSetPlan(userId, plan) {
  const allowed = ["trial", "free", "pro", "agency", "lifetime"];
  if (!allowed.includes(plan)) return false;
  const db = load();
  const u = db.users.find((x) => x.id === userId);
  if (!u) return false;
  u.plan = plan;
  if (plan === "trial") u.trialEnds = Date.now() + TRIAL_DAYS * DAY;
  save(db);
  return true;
}

export function adminExtendTrial(userId, days) {
  const db = load();
  const u = db.users.find((x) => x.id === userId);
  if (!u) return false;
  u.plan = "trial";
  const base = Math.max(Date.now(), u.trialEnds || 0);
  u.trialEnds = base + (Number(days) || 0) * DAY;
  save(db);
  return true;
}

export function adminToggleAdmin(userId, value) {
  const db = load();
  const u = db.users.find((x) => x.id === userId);
  if (!u) return false;
  u.isAdmin = !!value;
  save(db);
  return true;
}

export function adminDeleteUser(userId) {
  const db = load();
  const before = db.users.length;
  db.users = db.users.filter((x) => x.id !== userId);
  if (db.users.length === before) return false;
  save(db);
  return true;
}

export function authRouter() {
  const r = express.Router();

  r.post("/register", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!email || !email.includes("@")) return res.status(400).json({ error: "A valid email is required." });
    if (password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters." });

    const db = load();
    if (db.users.some((u) => u.email === email)) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    const { salt, hash } = hashPassword(password);
    const now = Date.now();
    const user = {
      id: crypto.randomUUID(),
      email,
      salt,
      hash,
      token: crypto.randomBytes(24).toString("hex"),
      plan: "trial",
      trialStart: now,
      trialEnds: now + TRIAL_DAYS * DAY,
      createdAt: new Date(now).toISOString(),
      // First-ever signup bootstraps admin when no ADMIN_EMAILS is configured.
      isAdmin: isAdminEmail(email) || (ADMIN_EMAILS.length === 0 && db.users.length === 0),
    };
    db.users.push(user);
    save(db);
    res.json({ token: user.token, user: publicUser(user), license: licenseFor(user) });
  });

  r.post("/login", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const db = load();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.salt, user.hash)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    if (!user.token) {
      user.token = crypto.randomBytes(24).toString("hex");
      save(db);
    }
    res.json({ token: user.token, user: publicUser(user), license: licenseFor(user) });
  });

  r.get("/me", (req, res) => {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Not authenticated." });
    const db = load();
    const user = db.users.find((u) => u.token === token);
    if (!user) return res.status(401).json({ error: "Invalid session." });
    res.json({ user: publicUser(user), license: licenseFor(user) });
  });

  return r;
}
