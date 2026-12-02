import type { Env, UserRow } from "./types";

const API = "https://api.telegram.org";

export async function tgCall(env: Env, method: string, body: Record<string, unknown>) {
  if (!env.TELEGRAM_BOT_TOKEN) return { ok: false, description: "Telegram token not configured" };
  try {
    const res = await fetch(`${API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data: any = await res.json().catch(() => ({}));
    return data;
  } catch (e: any) {
    return { ok: false, description: String(e?.message || e) };
  }
}

export async function tgSend(env: Env, chatId: string | number | null | undefined, text: string) {
  if (!chatId) return false;
  const r = await tgCall(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
  return !!r?.ok;
}

export const BRAND = "⚽️ <b>GoalCron</b>\n<i>Bet On Every Goal, Live.</i>\n";

export async function tgNotifyUser(env: Env, user: Pick<UserRow, "telegram_chat_id" | "telegram_linked">, text: string) {
  if (!user.telegram_linked || !user.telegram_chat_id) return false;
  return tgSend(env, user.telegram_chat_id, `${BRAND}\n${text}`);
}
