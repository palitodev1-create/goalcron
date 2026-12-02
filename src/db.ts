import type { Env, UserRow } from "./types";
import { now, uid } from "./lib";

export const DEFAULT_SETTINGS: Record<string, string> = {
  min_deposit: "1000",
  min_withdrawal: "1000",
  referral_bonus: "500",
  current_season: "2025",
  fallback_season: "2024",
  deposit_network: "USDT TRC20",
  deposit_address: "",
  withdrawal_networks: "USDT TRC20,USDT ERC20,BTC,ETH",
  verification_email: "1",
  verification_telegram: "1",
  live_cache_seconds: "1200",
  fixtures_cache_seconds: "21600",
  settlement_cache_seconds: "1800",
  large_win_threshold: "50000",
  admin_telegram_chat_id: "",
  email_enabled: "1",
  push_enabled: "1",
  telegram_enabled: "1",
  signup_bonus: "0",
  support_offline_note: "Our team is offline right now. We will reply as soon as we are back.",
};

export async function getSetting(env: Env, key: string): Promise<string> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>();
  if (row?.value !== undefined && row?.value !== null) return row.value;
  return DEFAULT_SETTINGS[key] ?? "";
}

export async function setSetting(env: Env, key: string, value: string): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  )
    .bind(key, value)
    .run();
}

export async function getSettings(env: Env): Promise<Record<string, string>> {
  const rows = await env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows.results || []) out[r.key] = r.value;
  return out;
}

export async function ensureWallet(env: Env, userId: string) {
  await env.DB.prepare(
    "INSERT INTO wallets (user_id, deposit_balance, withdrawal_balance, updated_at) VALUES (?, 0, 0, ?) ON CONFLICT(user_id) DO NOTHING",
  )
    .bind(userId, now())
    .run();
}

export async function getWallet(env: Env, userId: string) {
  await ensureWallet(env, userId);
  return (
    (await env.DB.prepare("SELECT * FROM wallets WHERE user_id = ?")
      .bind(userId)
      .first<{ user_id: string; deposit_balance: number; withdrawal_balance: number }>()) || {
      user_id: userId,
      deposit_balance: 0,
      withdrawal_balance: 0,
    }
  );
}

export async function credit(
  env: Env,
  userId: string,
  balance: "deposit" | "withdrawal",
  amountCents: number,
): Promise<void> {
  const col = balance === "deposit" ? "deposit_balance" : "withdrawal_balance";
  await ensureWallet(env, userId);
  await env.DB.prepare(`UPDATE wallets SET ${col} = ${col} + ?, updated_at = ? WHERE user_id = ?`)
    .bind(amountCents, now(), userId)
    .run();
}

export async function debit(
  env: Env,
  userId: string,
  balance: "deposit" | "withdrawal",
  amountCents: number,
): Promise<boolean> {
  const col = balance === "deposit" ? "deposit_balance" : "withdrawal_balance";
  await ensureWallet(env, userId);
  const res = await env.DB.prepare(
    `UPDATE wallets SET ${col} = ${col} - ?, updated_at = ? WHERE user_id = ? AND ${col} >= ?`,
  )
    .bind(amountCents, now(), userId, amountCents)
    .run();
  return (res.meta?.changes || 0) > 0;
}

export async function logTx(
  env: Env,
  userId: string,
  type: string,
  amount: number,
  balanceType: string,
  status: string,
  reference: string,
  note = "",
) {
  await env.DB.prepare(
    "INSERT INTO transactions (id, user_id, type, amount, balance_type, status, reference, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
  )
    .bind(uid("tx_"), userId, type, amount, balanceType, status, reference, note, now())
    .run();
}

export async function adminEvent(env: Env, type: string, message: string) {
  await env.DB.prepare("INSERT INTO admin_events (id, type, message, created_at) VALUES (?,?,?,?)")
    .bind(uid("ae_"), type, message, now())
    .run();
}

export async function findByEmail(env: Env, email: string) {
  return env.DB.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").bind(email).first<UserRow>();
}

export function notifyTypePref(user: UserRow, type: string): boolean {
  switch (type) {
    case "bet":
      return !!user.notify_bets;
    case "match":
      return !!user.notify_matches;
    case "wallet":
      return !!user.notify_wallet;
    case "admin":
      return !!user.notify_admin;
    case "announcement":
      return !!user.notify_announcements;
    default:
      return true;
  }
}
