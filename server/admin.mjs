// Admin API — full access to users, plans, trials and stats. Every route
// requires a bearer token belonging to an admin account.

import express from "express";
import {
  userFromToken,
  listUsers,
  adminStats,
  adminSetPlan,
  adminExtendTrial,
  adminToggleAdmin,
  adminDeleteUser,
} from "./auth.mjs";

function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const user = token ? userFromToken(token) : null;
  if (!user || !user.isAdmin) return res.status(403).json({ error: "Admin access required." });
  req.adminUser = user;
  next();
}

export function adminRouter() {
  const r = express.Router();
  r.use(requireAdmin);

  r.get("/stats", (_req, res) => res.json(adminStats()));
  r.get("/users", (_req, res) => res.json({ users: listUsers() }));

  r.post("/users/:id/plan", (req, res) => {
    const ok = adminSetPlan(req.params.id, String(req.body?.plan || ""));
    res.status(ok ? 200 : 400).json({ ok });
  });

  r.post("/users/:id/extend", (req, res) => {
    const ok = adminExtendTrial(req.params.id, Number(req.body?.days ?? 10));
    res.status(ok ? 200 : 404).json({ ok });
  });

  r.post("/users/:id/admin", (req, res) => {
    const ok = adminToggleAdmin(req.params.id, !!req.body?.isAdmin);
    res.status(ok ? 200 : 404).json({ ok });
  });

  r.delete("/users/:id", (req, res) => {
    // Don't let an admin delete their own account from the panel.
    if (req.params.id === req.adminUser.id) return res.status(400).json({ error: "You can't delete your own admin account." });
    const ok = adminDeleteUser(req.params.id);
    res.status(ok ? 200 : 404).json({ ok });
  });

  return r;
}
