import type { Env, UserRow } from "./types";
import { now, uid } from "./lib";
import { getSetting, notifyTypePref } from "./db";
import { sendPushToUser } from "./push";
import { tgNotifyUser } from "./telegram";

export type NotifyOptions = {
  title: string;
  body: string;
  url?: string;
  type?: "bet" | "match" | "wallet" | "admin" | "announcement" | "system";
  push?: boolean;
  telegram?: boolean;
};

export async function notifyUser(env: Env, userId: string, opts: NotifyOptions): Promise<void> {
  const title = opts.title;
  const body = opts.body;
  const type = opts.type || "system";
  await env.DB.prepare(
    "INSERT INTO notifications (id, user_id, title, body, url, created_at) VALUES (?,?,?,?,?,?)",
  )
    .bind(uid("nt_"), userId, title, body, opts.url || "/", now())
    .run();

  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!user) return;

  if (opts.push !== false && notifyTypePref(user, type) && (await getSetting(env, "push_enabled")) === "1") {
    try {
      await sendPushToUser(env, userId, { title, body, url: opts.url || "/", tag: type });
    } catch {
      // push failures must never break the request
    }
  }
  if (opts.telegram !== false && notifyTypePref(user, type) && (await getSetting(env, "telegram_enabled")) === "1") {
    try {
      await tgNotifyUser(env, user, `<b>${escapeHtml(title)}</b>\n${escapeHtml(body)}`);
    } catch {
      // ignore
    }
  }
}

export function escapeHtml(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function notifyAdmins(env: Env, message: string): Promise<void> {
  const admins = await env.DB.prepare("SELECT * FROM users WHERE role = 'admin'").all<UserRow>();
  for (const a of admins.results || []) {
    try {
      await sendPushToUser(env, a.id, { title: "GoalCron Admin", body: message, url: "/#/admin", tag: "admin" });
    } catch {
      // ignore
    }
  }
  const adminChat = await getSetting(env, "admin_telegram_chat_id");
  if (adminChat) {
    const { tgSend, BRAND } = await import("./telegram");
    await tgSend(env, adminChat, `${BRAND}\n<b>Admin alert</b>\n${escapeHtml(message)}`);
  }
}
