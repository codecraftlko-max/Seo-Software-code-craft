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

const publicUser = (u) => ({ email: u.email, createdAt: u.createdAt });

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
