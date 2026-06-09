// Client-side auth for the hosted web app. Talks to /api/auth on the Node
// backend, stores a bearer token locally, and reports the account's license
// (10-day trial or paid plan). Only used when running as the web app.

const TOKEN_KEY = "ccseo:token";

export interface License {
  plan: string;
  status: "active" | "expired";
  daysLeft: number | null;
  trialEndsAt: string | null;
}
export interface AuthUser {
  email: string;
  createdAt: string;
}
export interface Session {
  user: AuthUser;
  license: License;
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || "";
}
export function setToken(t: string): void {
  localStorage.setItem(TOKEN_KEY, t);
}
export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

async function authPost(
  path: string,
  body: unknown,
): Promise<{ token: string; user: AuthUser; license: License }> {
  const res = await fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AuthUser;
    license?: License;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data as { token: string; user: AuthUser; license: License };
}

export async function register(email: string, password: string): Promise<Session> {
  const { token, user, license } = await authPost("register", { email, password });
  setToken(token);
  return { user, license };
}

export async function login(email: string, password: string): Promise<Session> {
  const { token, user, license } = await authPost("login", { email, password });
  setToken(token);
  return { user, license };
}

export async function fetchSession(): Promise<Session | null> {
  const token = getToken();
  if (!token) return null;
  const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    if (res.status === 401) clearToken();
    return null;
  }
  return (await res.json()) as Session;
}

export function logout(): void {
  clearToken();
  location.reload();
}
