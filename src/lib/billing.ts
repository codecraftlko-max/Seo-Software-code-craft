// Client billing helper. Starts a checkout (card via Stripe, crypto via Coinbase
// Commerce) on the server and redirects the browser to the hosted payment page.

import { getToken } from "./auth";

export type Plan = "pro" | "agency" | "lifetime";
export type Method = "card" | "crypto";

export async function checkout(plan: Plan, method: Method): Promise<void> {
  const res = await fetch("/api/billing/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify({ plan, method }),
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) throw new Error(data.error || `Checkout failed (HTTP ${res.status})`);
  window.location.href = data.url;
}
