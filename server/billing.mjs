// Billing — card (Stripe) + crypto (Coinbase Commerce) checkout for upgrading a
// trial account to a paid plan. Provider keys live in server env vars; when a
// provider isn't configured the matching method returns a clear 503 so the UI
// can say so. Webhooks flip the account to the paid plan on confirmation.

import express from "express";
import crypto from "node:crypto";
import { userFromToken, setUserPlan } from "./auth.mjs";

const PLANS = {
  pro: { name: "Pro", price: 2900, interval: "month", label: "$29/mo" },
  agency: { name: "Agency", price: 7900, interval: "month", label: "$79/mo" },
  lifetime: { name: "Lifetime", price: 39900, interval: null, label: "$399 one-time" },
};

const STRIPE_SECRET = process.env.STRIPE_SECRET_KEY || "";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const COINBASE_KEY = process.env.COINBASE_COMMERCE_KEY || "";
const COINBASE_WEBHOOK_SECRET = process.env.COINBASE_WEBHOOK_SECRET || "";
const NOWPAYMENTS_API_KEY = process.env.NOWPAYMENTS_API_KEY || "";
const NOWPAYMENTS_IPN_SECRET = process.env.NOWPAYMENTS_IPN_SECRET || "";
const SITE_URL = process.env.SITE_URL || "http://localhost:8787";

function authUser(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  return token ? userFromToken(token) : null;
}

// Lazy Stripe import so the server runs even if the package isn't installed.
let _stripe = null;
async function getStripe() {
  if (_stripe) return _stripe;
  if (!STRIPE_SECRET) return null;
  const { default: Stripe } = await import("stripe");
  _stripe = new Stripe(STRIPE_SECRET);
  return _stripe;
}

async function createStripeSession(user, planId) {
  const p = PLANS[planId];
  const stripe = await getStripe();
  const session = await stripe.checkout.sessions.create({
    mode: p.interval ? "subscription" : "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          product_data: { name: `Code Craft SEO Suite — ${p.name}` },
          unit_amount: p.price,
          ...(p.interval ? { recurring: { interval: p.interval } } : {}),
        },
      },
    ],
    client_reference_id: user.id,
    metadata: { userId: user.id, plan: planId },
    customer_email: user.email,
    success_url: `${SITE_URL}/app?upgraded=1`,
    cancel_url: `${SITE_URL}/#pricing`,
  });
  return session.url;
}

async function createCoinbaseCharge(user, planId) {
  const p = PLANS[planId];
  const res = await fetch("https://api.commerce.coinbase.com/charges", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CC-Api-Key": COINBASE_KEY,
      "X-CC-Version": "2018-03-22",
    },
    body: JSON.stringify({
      name: `Code Craft SEO Suite — ${p.name}`,
      description: `${p.label} plan`,
      pricing_type: "fixed_price",
      local_price: { amount: (p.price / 100).toFixed(2), currency: "USD" },
      metadata: { userId: user.id, plan: planId },
      redirect_url: `${SITE_URL}/app?upgraded=1`,
      cancel_url: `${SITE_URL}/#pricing`,
    }),
  });
  if (!res.ok) throw new Error(`Coinbase Commerce HTTP ${res.status}`);
  const j = await res.json();
  return j.data;
}

async function createNowPaymentsInvoice(user, planId) {
  const p = PLANS[planId];
  const res = await fetch("https://api.nowpayments.io/v1/invoice", {
    method: "POST",
    headers: { "x-api-key": NOWPAYMENTS_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      price_amount: p.price / 100,
      price_currency: "usd",
      order_id: `${user.id}:${planId}`,
      order_description: `Code Craft SEO Suite — ${p.name}`,
      ipn_callback_url: `${SITE_URL}/api/billing/webhook/nowpayments`,
      success_url: `${SITE_URL}/app?upgraded=1`,
      cancel_url: `${SITE_URL}/#pricing`,
    }),
  });
  if (!res.ok) throw new Error(`NOWPayments HTTP ${res.status}`);
  const j = await res.json();
  return j.invoice_url;
}

// NOWPayments signs the IPN body as HMAC-SHA512 over the key-sorted JSON.
function sortObject(obj) {
  if (Array.isArray(obj)) return obj.map(sortObject);
  if (obj && typeof obj === "object") {
    return Object.keys(obj)
      .sort()
      .reduce((acc, k) => {
        acc[k] = sortObject(obj[k]);
        return acc;
      }, {});
  }
  return obj;
}

export function billingRouter() {
  const r = express.Router();

  r.get("/plans", (_req, res) => {
    res.json({ plans: PLANS, methods: { card: !!STRIPE_SECRET, crypto: !!(NOWPAYMENTS_API_KEY || COINBASE_KEY) } });
  });

  r.post("/checkout", async (req, res) => {
    const user = authUser(req);
    if (!user) return res.status(401).json({ error: "Please sign in first." });
    const planId = String(req.body?.plan || "");
    const method = String(req.body?.method || "card");
    if (!PLANS[planId]) return res.status(400).json({ error: "Unknown plan." });
    try {
      if (method === "crypto") {
        if (NOWPAYMENTS_API_KEY) {
          const url = await createNowPaymentsInvoice(user, planId);
          return res.json({ url, provider: "nowpayments" });
        }
        if (COINBASE_KEY) {
          const charge = await createCoinbaseCharge(user, planId);
          return res.json({ url: charge.hosted_url, provider: "coinbase" });
        }
        return res.status(503).json({ error: "Crypto payments aren't configured yet (set NOWPAYMENTS_API_KEY)." });
      }
      if (!STRIPE_SECRET) return res.status(503).json({ error: "Card payments aren't configured yet (set STRIPE_SECRET_KEY)." });
      const url = await createStripeSession(user, planId);
      return res.json({ url, provider: "stripe" });
    } catch (e) {
      return res.status(502).json({ error: String(e?.message || e) });
    }
  });

  // Stripe webhook — verifies signature against the raw body.
  r.post("/webhook/stripe", async (req, res) => {
    const stripe = await getStripe();
    if (!stripe || !STRIPE_WEBHOOK_SECRET) return res.status(503).end();
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody, req.headers["stripe-signature"], STRIPE_WEBHOOK_SECRET);
    } catch (e) {
      return res.status(400).send(`Webhook signature error: ${e.message}`);
    }
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      const userId = s.client_reference_id || s.metadata?.userId;
      const plan = s.metadata?.plan;
      if (userId && plan) setUserPlan(userId, plan);
    }
    res.json({ received: true });
  });

  // Coinbase Commerce webhook — HMAC-SHA256 of the raw body.
  r.post("/webhook/coinbase", (req, res) => {
    if (!COINBASE_WEBHOOK_SECRET) return res.status(503).end();
    const sig = req.headers["x-cc-webhook-signature"];
    const computed = crypto.createHmac("sha256", COINBASE_WEBHOOK_SECRET).update(req.rawBody).digest("hex");
    if (sig !== computed) return res.status(400).send("Invalid signature");
    let payload;
    try {
      payload = JSON.parse(req.rawBody.toString("utf8"));
    } catch {
      return res.status(400).end();
    }
    const event = payload.event;
    if (event && (event.type === "charge:confirmed" || event.type === "charge:resolved")) {
      const md = event.data?.metadata || {};
      if (md.userId && md.plan) setUserPlan(md.userId, md.plan);
    }
    res.json({ received: true });
  });

  // NOWPayments IPN — HMAC-SHA512 of the key-sorted JSON body.
  r.post("/webhook/nowpayments", (req, res) => {
    if (!NOWPAYMENTS_IPN_SECRET) return res.status(503).end();
    let payload;
    try {
      payload = JSON.parse(req.rawBody.toString("utf8"));
    } catch {
      return res.status(400).end();
    }
    const computed = crypto
      .createHmac("sha512", NOWPAYMENTS_IPN_SECRET)
      .update(JSON.stringify(sortObject(payload)))
      .digest("hex");
    if (req.headers["x-nowpayments-sig"] !== computed) return res.status(400).send("Invalid signature");
    if (payload.payment_status === "finished" || payload.payment_status === "confirmed") {
      const [userId, plan] = String(payload.order_id || "").split(":");
      if (userId && plan && PLANS[plan]) setUserPlan(userId, plan);
    }
    res.json({ received: true });
  });

  return r;
}
