import type { Env, UserRow } from "./types";

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

export const now = () => Math.floor(Date.now() / 1000);
export const uid = (prefix = "") =>
  prefix + crypto.randomUUID().replace(/-/g, "");
export const randomCode = () =>
  String(Math.floor(100000 + Math.random() * 900000));
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const v = Math.abs(cents) / 100;
  return sign + "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function parseMoney(v: unknown): number {
  const n = typeof v === "string" ? parseFloat(v.replace(/[^0-9.\-]/g, "")) : Number(v);
  if (!isFinite(n)) return NaN;
  return Math.round(n * 100);
}

export function base64url(bytes: Uint8Array | ArrayBuffer): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function enc(s: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
}
export function dec(b: Uint8Array): string {
  return new TextDecoder().decode(b);
}

export async function sha256Hex(s: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", enc(s));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const PBKDF2_ITER = 100000;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITER, hash: "SHA-256" },
    key,
    256,
  );
  return `${base64url(salt)}$${base64url(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [saltB64, hashB64] = stored.split("$");
    if (!saltB64 || !hashB64) return false;
    const salt = base64urlDecode(saltB64);
    const key = await crypto.subtle.importKey("raw", enc(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt, iterations: PBKDF2_ITER, hash: "SHA-256" },
      key,
      256,
    );
    const a = new Uint8Array(bits);
    const b = base64urlDecode(hashB64);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  } catch {
    return false;
  }
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function signToken(payload: Record<string, unknown>, secret: string): Promise<string> {
  const body = base64url(enc(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc(body));
  return `${body}.${base64url(sig)}`;
}

export async function verifyToken(token: string, secret: string): Promise<any | null> {
  try {
    const [body, sig] = token.split(".");
    if (!body || !sig) return null;
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), base64urlDecode(sig), enc(body));
    if (!ok) return null;
    const payload = JSON.parse(dec(base64urlDecode(body)));
    if (payload.exp && payload.exp < now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export const SESSION_TTL = 60 * 60 * 24 * 30;

export async function issueSession(env: Env, user: UserRow): Promise<string> {
  return signToken(
    { sub: user.id, role: user.role, exp: now() + SESSION_TTL },
    env.SESSION_SECRET || "goalcron-dev-secret",
  );
}

export async function readUser(env: Env, req: Request): Promise<UserRow | null> {
  const auth = req.headers.get("authorization") || "";
  let token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) {
    const cookie = req.headers.get("cookie") || "";
    const m = cookie.match(/(?:^|;\s*)gc_session=([^;]+)/);
    if (m) token = decodeURIComponent(m[1]);
  }
  if (!token) return null;
  const payload = await verifyToken(token, env.SESSION_SECRET || "goalcron-dev-secret");
  if (!payload?.sub) return null;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(payload.sub).first<UserRow>();
  if (!user || user.is_blocked) return null;
  return user;
}

export function publicUser(u: UserRow, wallet?: { deposit_balance: number; withdrawal_balance: number }) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    country: u.country,
    role: u.role,
    referral_code: u.referral_code,
    is_verified: !!u.is_verified,
    verification_method: u.verification_method,
    telegram_linked: !!u.telegram_linked,
    telegram_username: u.telegram_username,
    avatar_url: (u as any).avatar_url || null,
    has_withdrawal_pin: !!(u as any).withdrawal_pin_hash,
    withdrawal_network: u.withdrawal_network,
    withdrawal_address: u.withdrawal_address,
    notify: {
      bets: !!u.notify_bets,
      matches: !!u.notify_matches,
      wallet: !!u.notify_wallet,
      admin: !!u.notify_admin,
      announcements: !!u.notify_announcements,
    },
    created_at: u.created_at,
    deposit_balance: wallet?.deposit_balance ?? 0,
    withdrawal_balance: wallet?.withdrawal_balance ?? 0,
  };
}

export function clientIp(req: Request): string {
  return req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "";
}

export function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}
export function isPhone(s: string): boolean {
  return /^[+]?[0-9\s\-()]{7,20}$/.test(s);
}

export const ALLOWED_LEAGUES: { id: number; name: string; country: string; category: string }[] = [
  { id: 39, name: "Premier League", country: "England", category: "premier" },
  { id: 140, name: "La Liga", country: "Spain", category: "european" },
  { id: 135, name: "Serie A", country: "Italy", category: "european" },
  { id: 78, name: "Bundesliga", country: "Germany", category: "european" },
  { id: 61, name: "Ligue 1", country: "France", category: "european" },
  { id: 71, name: "Serie A", country: "Brazil", category: "brazilian" },
  { id: 1, name: "World Cup", country: "World", category: "world" },
  { id: 2, name: "UEFA Champions League", country: "Europe", category: "european" },
  { id: 3, name: "UEFA Europa League", country: "Europe", category: "european" },
];

export const LEAGUE_IDS = ALLOWED_LEAGUES.map((l) => l.id);

export function leagueCategory(leagueId: number): string {
  return ALLOWED_LEAGUES.find((l) => l.id === leagueId)?.category || "clubs";
}

export function leagueMeta(leagueId: number): { name: string; country: string } {
  const l = ALLOWED_LEAGUES.find((x) => x.id === leagueId);
  return { name: l?.name || "Football", country: l?.country || "" };
}

export function fmtDate(ts: number, tz = "Africa/Lagos"): string {
  return new Date(ts * 1000).toLocaleString("en-GB", {
    timeZone: tz,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function dayString(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}
