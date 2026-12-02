import type { Env, UserRow } from "./types";
import { money, now, randomCode, uid } from "./lib";
import { getWallet, setSetting } from "./db";
import { tgSend, tgCall, BRAND } from "./telegram";
import { notifyAdmins } from "./notify";

const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function linkUser(env: Env, user: UserRow, chatId: string, username: string) {
  await env.DB.prepare("UPDATE users SET telegram_chat_id = ?, telegram_username = ?, telegram_linked = 1 WHERE id = ?")
    .bind(chatId, username, user.id)
    .run();
  await env.DB.prepare("UPDATE users SET telegram_linked = 0, telegram_chat_id = NULL WHERE telegram_chat_id = ? AND id <> ?")
    .bind(chatId, user.id)
    .run();
  if (user.role === "admin") await setSetting(env, "admin_telegram_chat_id", chatId);
  await env.DB.prepare("DELETE FROM telegram_states WHERE chat_id = ?").bind(chatId).run();

  const fresh = (await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>())!;
  if (!fresh.is_verified && fresh.verification_method === "telegram") {
    const code = randomCode();
    await env.DB.prepare(
      "INSERT INTO verification_codes (id, user_id, code, method, expires_at, created_at) VALUES (?,?,?,?,?,?)",
    )
      .bind(uid("vc_"), fresh.id, code, "telegram", now() + 600, now())
      .run();
    await tgSend(
      env,
      chatId,
      `${BRAND}\n✅ Telegram linked to <b>${esc(fresh.email)}</b>\n\n<b>Your verification code</b>\n<code>${code}</code>\n\nExpires in 10 minutes. Enter it in the GoalCron app.`,
    );
    return;
  }
  const w = await getWallet(env, fresh.id);
  await tgSend(
    env,
    chatId,
    `${BRAND}\n✅ Telegram linked to <b>${esc(fresh.email)}</b>\n\nDeposit: <b>${money(w.deposit_balance)}</b>\nWithdrawal: <b>${money(w.withdrawal_balance)}</b>\n\nCommands: /balance · /mybets · /lastbet · /unlink`,
  );
}

export async function handleTelegramUpdate(env: Env, update: any): Promise<void> {
  const msg = update?.message || update?.edited_message;
  if (!msg?.chat?.id) return;
  const chatId = String(msg.chat.id);
  const username = msg.from?.username || [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || "";
  const text = String(msg.text || "").trim();

  const linked = await env.DB.prepare("SELECT * FROM users WHERE telegram_chat_id = ? AND telegram_linked = 1")
    .bind(chatId)
    .first<UserRow>();

  if (text === "/start" || text.startsWith("/start ")) {
    const payload = text.split(" ")[1] || "";
    if (payload && payload.includes("@")) {
      const u = await env.DB.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").bind(payload.trim()).first<UserRow>();
      if (u) return void (await linkUser(env, u, chatId, username));
    }
    if (linked) {
      const w = await getWallet(env, linked.id);
      await tgSend(
        env,
        chatId,
        `${BRAND}\nWelcome back, <b>${esc(linked.name)}</b>!\n\nDeposit: <b>${money(w.deposit_balance)}</b>\nWithdrawal: <b>${money(w.withdrawal_balance)}</b>\n\nCommands: /balance · /mybets · /lastbet · /unlink`,
      );
      return;
    }
    await env.DB.prepare(
      "INSERT INTO telegram_states (chat_id, state, updated_at) VALUES (?, 'awaiting_email', ?) ON CONFLICT(chat_id) DO UPDATE SET state='awaiting_email', updated_at=excluded.updated_at",
    )
      .bind(chatId, now())
      .run();
    await tgSend(
      env,
      chatId,
      `${BRAND}\nWelcome to GoalCron — <i>Bet On Every Goal, Live.</i>\n\nEnter your <b>GoalCron Email</b> to link your account.`,
    );
    return;
  }

  if (text === "/unlink") {
    if (linked) {
      await env.DB.prepare("UPDATE users SET telegram_linked = 0, telegram_chat_id = NULL WHERE id = ?").bind(linked.id).run();
      await tgSend(env, chatId, `${BRAND}\nYour Telegram has been unlinked from ${esc(linked.email)}.`);
    } else {
      await tgSend(env, chatId, `${BRAND}\nNo GoalCron account is linked to this Telegram.`);
    }
    return;
  }

  if (!linked) {
    const state = await env.DB.prepare("SELECT * FROM telegram_states WHERE chat_id = ?").bind(chatId).first<any>();
    const email = text.toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      const u = await env.DB.prepare("SELECT * FROM users WHERE lower(email) = ?").bind(email).first<UserRow>();
      if (!u) {
        await tgSend(env, chatId, `${BRAND}\nNo GoalCron account found for <b>${esc(email)}</b>.\n\nCheck the email or sign up first.`);
        return;
      }
      await linkUser(env, u, chatId, username);
      return;
    }
    if (state?.state === "awaiting_email") {
      await tgSend(env, chatId, `${BRAND}\nPlease send the email address you used to sign up on GoalCron.`);
      return;
    }
    await tgSend(env, chatId, `${BRAND}\nSend /start to link your GoalCron account.`);
    return;
  }

  if (text === "/balance") {
    const w = await getWallet(env, linked.id);
    await tgSend(
      env,
      chatId,
      `${BRAND}\n<b>Your balances</b>\nDeposit: <b>${money(w.deposit_balance)}</b>\nWithdrawal: <b>${money(w.withdrawal_balance)}</b>\nTotal: <b>${money(w.deposit_balance + w.withdrawal_balance)}</b>`,
    );
    return;
  }

  if (text === "/mybets") {
    const bets = await env.DB.prepare("SELECT * FROM bets WHERE user_id = ? ORDER BY created_at DESC LIMIT 5")
      .bind(linked.id)
      .all<any>();
    if (!bets.results?.length) {
      await tgSend(env, chatId, `${BRAND}\nYou have no bets yet. Open the app to place your first bet.`);
      return;
    }
    const lines = bets.results.map(
      (b) =>
        `#${b.id.slice(-6).toUpperCase()} · ${esc(b.plan_name)} · ${money(b.capital)} · ${b.status} · profit ${money(b.paid_profit || 0)}`,
    );
    await tgSend(env, chatId, `${BRAND}\n<b>Your last bets</b>\n\n${lines.join("\n")}`);
    return;
  }

  if (text === "/lastbet") {
    const b = await env.DB.prepare("SELECT * FROM bets WHERE user_id = ? ORDER BY created_at DESC LIMIT 1")
      .bind(linked.id)
      .first<any>();
    if (!b) {
      await tgSend(env, chatId, `${BRAND}\nYou have no bets yet.`);
      return;
    }
    const sels = await env.DB.prepare("SELECT * FROM bet_selections WHERE bet_id = ?").bind(b.id).all<any>();
    const lines = (sels.results || []).map(
      (s) => `• ${esc(s.home_name)} vs ${esc(s.away_name)} — ${s.prediction} (${s.status_short} ${s.home_goals ?? "-"}:${s.away_goals ?? "-"})`,
    );
    await tgSend(
      env,
      chatId,
      `${BRAND}\n<b>Last bet</b> · ${b.status}\n${esc(b.plan_name)} · Stake ${money(b.capital)}\nPotential payout ${money(b.expected_payout)}\n\n${lines.join("\n")}`,
    );
    return;
  }

  if (text === "/help" || text === "/menu") {
    await tgSend(
      env,
      chatId,
      `${BRAND}\n<b>Commands</b>\n/balance — wallet balances\n/mybets — last 5 bets\n/lastbet — details of your last bet\n/unlink — unlink this Telegram\n\nOr simply send a message here to reach support.`,
    );
    return;
  }

  if (text.startsWith("/")) {
    await tgSend(env, chatId, `${BRAND}\nUnknown command. Try /balance, /mybets, /lastbet or /unlink.`);
    return;
  }

  if (text) {
    await env.DB.prepare(
      "INSERT INTO support_messages (id, user_id, sender_type, message, created_at) VALUES (?,?, 'user', ?, ?)",
    )
      .bind(uid("msg_"), linked.id, `[Telegram] ${text}`.slice(0, 4000), now())
      .run();
    await env.DB.prepare(
      `INSERT INTO support_tickets (id, user_id, status, last_message_at, unread_admin_count, created_at)
       VALUES (?,?, 'open', ?, 1, ?)
       ON CONFLICT(user_id) DO UPDATE SET status='open', last_message_at=excluded.last_message_at,
         unread_admin_count = unread_admin_count + 1`,
    )
      .bind(uid("tk_"), linked.id, now(), now())
      .run();
    await notifyAdmins(env, `Telegram support message from ${linked.name}: ${text.slice(0, 140)}`);
    await tgSend(env, chatId, `${BRAND}\n✅ Your message has been sent to GoalCron support. We will reply here and in the app.`);
  }
}

export async function setTelegramWebhook(env: Env, url: string) {
  return tgCall(env, "setWebhook", {
    url,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET || undefined,
    allowed_updates: ["message", "edited_message"],
    drop_pending_updates: true,
  });
}
