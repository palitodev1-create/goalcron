import { Hono } from "hono";
import type { Env, UserRow } from "./types";
import { money, now, publicUser, readUser, uid } from "./lib";
import { credit, debit, getSettings, getWallet, logTx, notifyTypePref, setSetting } from "./db";
import { notifyAdmins, notifyUser } from "./notify";
import { sendEmail } from "./email";
import { apiHealth, apiFootball, refreshLive } from "./football";
import { sendPushToUser } from "./push";
import { createPaymentMethod, deletePaymentMethod, listPaymentMethods, updatePaymentMethod } from "./payments";
import { settleVirtualBets, virtualOverview, virtualTeams } from "./virtual";
import { tgSend, BRAND } from "./telegram";

export const admin = new Hono<{ Bindings: Env }>();

admin.use("*", async (c, next) => {
  const user = await readUser(c.env, c.req.raw);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  if (user.role !== "admin") return c.json({ error: "Admin access only" }, 403);
  c.set("user" as never, user as never);
  await next();
});

const SENSITIVE = new Set(["api_football_key_1", "api_football_key_2", "brevo_api_key", "email_api_key"]);

admin.get("/overview", async (c) => {
  const q = async (sql: string, ...args: any[]) =>
    (await c.env.DB.prepare(sql).bind(...args).first<any>()) || {};
  const users = await q("SELECT COUNT(*) as c FROM users WHERE role='user'");
  const verified = await q("SELECT COUNT(*) as c FROM users WHERE is_verified=1 AND role='user'");
  const staked = await q("SELECT SUM(capital) as s FROM bets");
  const paid = await q("SELECT SUM(payout) as s FROM bets WHERE status='WON'");
  const profit = await q("SELECT SUM(capital) as s FROM bets WHERE status='LOST'");
  const pendingWd = await q("SELECT COUNT(*) as c, SUM(amount) as s FROM withdrawals WHERE status='PENDING'");
  const pendingDep = await q("SELECT COUNT(*) as c, SUM(amount) as s FROM deposits WHERE status='PENDING'");
  const activeBets = await q("SELECT COUNT(*) as c FROM bets WHERE status='ACTIVE'");
  const won = await q("SELECT COUNT(*) as c FROM bets WHERE status='WON'");
  const lost = await q("SELECT COUNT(*) as c FROM bets WHERE status='LOST'");
  const liabilities = await q("SELECT SUM(expected_payout) as s FROM bets WHERE status='ACTIVE'");
  const msg = await q("SELECT COUNT(*) as c FROM support_tickets WHERE unread_admin_count > 0");
  return c.json({
    total_users: users.c || 0,
    verified_users: verified.c || 0,
    total_staked: staked.s || 0,
    total_paid_out: paid.s || 0,
    gross_profit: (staked.s || 0) - (paid.s || 0),
    losing_stakes: profit.s || 0,
    pending_withdrawals: pendingWd.c || 0,
    pending_withdrawals_amount: pendingWd.s || 0,
    pending_deposits: pendingDep.c || 0,
    pending_deposits_amount: pendingDep.s || 0,
    active_bets: activeBets.c || 0,
    bets_won: won.c || 0,
    bets_lost: lost.c || 0,
    open_liability: liabilities.s || 0,
    unread_support: msg.c || 0,
    api: await apiHealth(c.env),
  });
});

admin.get("/users", async (c) => {
  const search = String(c.req.query("search") || "").trim();
  const page = Math.max(0, Number(c.req.query("page") || 0));
  const limit = 50;
  let sql = "SELECT u.*, w.deposit_balance, w.withdrawal_balance FROM users u LEFT JOIN wallets w ON w.user_id = u.id";
  const args: any[] = [];
  if (search) {
    sql += " WHERE u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.referral_code LIKE ?";
    const q = `%${search}%`;
    args.push(q, q, q, q);
  }
  sql += " ORDER BY u.created_at DESC LIMIT ? OFFSET ?";
  args.push(limit, page * limit);
  const rows = await c.env.DB.prepare(sql).bind(...args).all<any>();
  return c.json({
    users: (rows.results || []).map((u) => ({
      ...publicUser(u, { deposit_balance: u.deposit_balance || 0, withdrawal_balance: u.withdrawal_balance || 0 }),
      is_blocked: !!u.is_blocked,
      last_login_at: u.last_login_at,
    })),
    page,
  });
});

admin.get("/users/:id", async (c) => {
  const id = c.req.param("id");
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<any>();
  if (!u) return c.json({ error: "User not found" }, 404);
  const wallet = await getWallet(c.env, id);
  const bets = await c.env.DB.prepare("SELECT * FROM bets WHERE user_id = ? ORDER BY created_at DESC LIMIT 30")
    .bind(id)
    .all<any>();
  const deposits = await c.env.DB.prepare("SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC LIMIT 20")
    .bind(id)
    .all<any>();
  const withdrawals = await c.env.DB.prepare("SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC LIMIT 20")
    .bind(id)
    .all<any>();
  const referrals = await c.env.DB.prepare("SELECT COUNT(*) as c FROM referrals WHERE referrer_id = ?")
    .bind(id)
    .first<any>();
  return c.json({
    user: { ...publicUser(u, wallet), is_blocked: !!u.is_blocked, last_login_at: u.last_login_at, phone: u.phone },
    bets: bets.results || [],
    deposits: deposits.results || [],
    withdrawals: withdrawals.results || [],
    referrals: referrals?.c || 0,
  });
});

admin.post("/users/:id/block", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const blocked = b.blocked ? 1 : 0;
  await c.env.DB.prepare("UPDATE users SET is_blocked = ? WHERE id = ?").bind(blocked, c.req.param("id")).run();
  return c.json({ ok: true, blocked: !!blocked });
});

admin.post("/users/:id/message", async (c) => {
  const id = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const type = b.type === "email" ? "email" : b.type === "telegram" ? "telegram" : "inapp";
  const message = String(b.message || "").trim();
  const subject = String(b.subject || "Message from GoalCron").trim();
  if (!message) return c.json({ error: "Message cannot be empty." }, 400);
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  if (!u) return c.json({ error: "User not found" }, 404);

  if (type === "email") {
    const r = await sendEmail(c.env, u.email, subject, `<p>${escapeText(message).replace(/\n/g, "<br>")}</p>`, {
      title: subject,
    });
    if (!r.ok) return c.json({ error: r.error || "Email failed" }, 400);
    return c.json({ ok: true, message: "Email sent." });
  }

  if (type === "telegram") {
    if (!u.telegram_linked || !u.telegram_chat_id) {
      return c.json({ error: "This user has not linked Telegram." }, 400);
    }
    const sent = await tgSend(c.env, u.telegram_chat_id, `${BRAND}\n<b>Message from GoalCron</b>\n${escapeText(message)}`);
    if (!sent) return c.json({ error: "Telegram delivery failed." }, 400);
    await c.env.DB.prepare("INSERT INTO notifications (id,user_id,title,body,url,created_at) VALUES (?,?,?,?,?,?)")
      .bind(uid("nt_"), id, "Telegram message", message.slice(0, 500), "/#/support", now())
      .run();
    return c.json({ ok: true, message: "Telegram message sent." });
  }

  await c.env.DB.prepare(
    "INSERT INTO support_messages (id, user_id, sender_type, message, created_at) VALUES (?,?, 'admin', ?, ?)",
  )
    .bind(uid("msg_"), id, message, now())
    .run();
  await c.env.DB.prepare(
    `INSERT INTO support_tickets (id, user_id, status, last_message_at, unread_user_count, created_at)
     VALUES (?,?, 'open', ?, 1, ?)
     ON CONFLICT(user_id) DO UPDATE SET status='open', last_message_at=excluded.last_message_at,
       unread_user_count = unread_user_count + 1`,
  )
    .bind(uid("tk_"), id, now(), now())
    .run();
  await notifyUser(c.env, id, { title: "Message from GoalCron support", body: message.slice(0, 400), url: "/#/support", type: "admin" });
  return c.json({ ok: true, message: "Message sent to user." });
});

admin.post("/users/:id/verify", async (c) => {
  await c.env.DB.prepare("UPDATE users SET is_verified = 1 WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

admin.post("/users/:id/avatar", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const image = typeof b.image === "string" ? b.image : "";
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(image)) return c.json({ error: "Invalid image." }, 400);
  if (image.length > 300000) return c.json({ error: "Image too large (max 200KB)." }, 400);
  await c.env.DB.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").bind(image, c.req.param("id")).run();
  return c.json({ ok: true });
});

admin.post("/users/:id/reset-pin", async (c) => {
  await c.env.DB.prepare("UPDATE users SET withdrawal_pin_hash = NULL, withdrawal_pin_at = NULL WHERE id = ?")
    .bind(c.req.param("id"))
    .run();
  return c.json({ ok: true, message: "Withdrawal PIN reset. The user must set a new one." });
});

admin.post("/users/:id/adjust", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const amount = Math.round(Number(b.amount));
  const balance = b.balance === "withdrawal" ? "withdrawal" : "deposit";
  if (!isFinite(amount) || amount === 0) return c.json({ error: "Enter a non-zero amount." }, 400);
  if (amount > 0) await credit(c.env, c.req.param("id"), balance, amount);
  else {
    const ok = await debit(c.env, c.req.param("id"), balance, -amount);
    if (!ok) return c.json({ error: "Insufficient balance for this adjustment." }, 400);
  }
  await logTx(c.env, c.req.param("id"), "ADMIN_ADJUSTMENT", amount, balance, "COMPLETED", "admin", String(b.note || ""));
  return c.json({ ok: true });
});

/* ------------------------------- PLANS ------------------------------- */

admin.get("/plans", async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM plans ORDER BY sort_order ASC").all<any>();
  return c.json({ plans: rows.results || [] });
});

admin.post("/plans", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const name = String(b.name || "").trim();
  const rate = Number(b.rate_percent);
  const min = Number(b.min_matches);
  const max = Number(b.max_matches);
  if (!name) return c.json({ error: "Plan name is required." }, 400);
  if (!isFinite(rate) || rate <= 0 || rate > 500) return c.json({ error: "Rate percent must be between 0 and 500." }, 400);
  if (!Number.isInteger(min) || min < 1) return c.json({ error: "Minimum matches must be at least 1." }, 400);
  if (!Number.isInteger(max) || max < min) return c.json({ error: "Maximum matches must be at least the minimum." }, 400);
  const id = uid("plan_");
  await c.env.DB.prepare(
    "INSERT INTO plans (id, name, rate_percent, min_matches, max_matches, description, active, sort_order, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
  )
    .bind(id, name, rate, min, max, String(b.description || ""), b.active === false ? 0 : 1, Number(b.sort_order) || 0, now())
    .run();
  return c.json({ ok: true, id });
});

admin.patch("/plans/:id", async (c) => {
  const id = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const existing = await c.env.DB.prepare("SELECT * FROM plans WHERE id = ?").bind(id).first<any>();
  if (!existing) return c.json({ error: "Plan not found" }, 404);
  const name = b.name !== undefined ? String(b.name).trim() : existing.name;
  const rate = b.rate_percent !== undefined ? Number(b.rate_percent) : existing.rate_percent;
  const min = b.min_matches !== undefined ? Number(b.min_matches) : existing.min_matches;
  const max = b.max_matches !== undefined ? Number(b.max_matches) : existing.max_matches;
  if (min < 1 || max < min) return c.json({ error: "Check the min/max match values." }, 400);
  if (rate <= 0) return c.json({ error: "Rate must be positive." }, 400);
  await c.env.DB.prepare(
    "UPDATE plans SET name=?, rate_percent=?, min_matches=?, max_matches=?, description=?, active=?, sort_order=? WHERE id=?",
  )
    .bind(
      name,
      rate,
      min,
      max,
      b.description !== undefined ? String(b.description) : existing.description,
      b.active !== undefined ? (b.active ? 1 : 0) : existing.active,
      b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
      id,
    )
    .run();
  return c.json({ ok: true });
});

admin.delete("/plans/:id", async (c) => {
  const used = await c.env.DB.prepare("SELECT COUNT(*) as c FROM bets WHERE plan_id = ?").bind(c.req.param("id")).first<any>();
  if ((used?.c || 0) > 0) {
    await c.env.DB.prepare("UPDATE plans SET active = 0 WHERE id = ?").bind(c.req.param("id")).run();
    return c.json({ ok: true, deactivated: true, message: "Plan has bets attached, so it was deactivated instead of deleted." });
  }
  await c.env.DB.prepare("DELETE FROM plans WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

/* ------------------------------- BETS ------------------------------- */

admin.get("/bets", async (c) => {
  const status = c.req.query("status") || "ALL";
  const search = String(c.req.query("search") || "").trim();
  let sql = `SELECT b.*, u.name as user_name, u.email as user_email FROM bets b JOIN users u ON u.id=b.user_id`;
  const where: string[] = [];
  const args: any[] = [];
  if (status !== "ALL") {
    where.push("b.status = ?");
    args.push(status);
  }
  if (search) {
    where.push("(u.email LIKE ? OR u.name LIKE ? OR b.id LIKE ?)");
    args.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (where.length) sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY b.created_at DESC LIMIT 200";
  const rows = await c.env.DB.prepare(sql).bind(...args).all<any>();
  const list = rows.results || [];
  if (list.length) {
    const ids = list.map((b) => b.id);
    const sels = await c.env.DB.prepare(
      `SELECT * FROM bet_selections WHERE bet_id IN (${ids.map(() => "?").join(",")})`,
    )
      .bind(...ids)
      .all<any>();
    for (const b of list) b.selections = (sels.results || []).filter((s) => s.bet_id === b.id);
  }
  return c.json({ bets: list });
});

admin.get("/bets/:id", async (c) => {
  const b = await c.env.DB.prepare("SELECT * FROM bets WHERE id = ?").bind(c.req.param("id")).first<any>();
  if (!b) return c.json({ error: "Not found" }, 404);
  const sels = await c.env.DB.prepare("SELECT * FROM bet_selections WHERE bet_id = ?").bind(b.id).all<any>();
  return c.json({ bet: { ...b, selections: sels.results || [] } });
});

/* ------------------------------- DEPOSITS / WITHDRAWALS ------------------------------- */

admin.get("/deposits", async (c) => {
  const status = c.req.query("status") || "ALL";
  const sql =
    status === "ALL"
      ? "SELECT d.*, u.name as user_name, u.email as user_email FROM deposits d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT 200"
      : "SELECT d.*, u.name as user_name, u.email as user_email FROM deposits d JOIN users u ON u.id=d.user_id WHERE d.status=? ORDER BY d.created_at DESC LIMIT 200";
  const rows = status === "ALL" ? await c.env.DB.prepare(sql).all<any>() : await c.env.DB.prepare(sql).bind(status).all<any>();
  return c.json({ deposits: rows.results || [] });
});

admin.post("/deposits/:id/approve", async (c) => {
  const id = c.req.param("id");
  const d = await c.env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(id).first<any>();
  if (!d) return c.json({ error: "Deposit not found" }, 404);
  if (d.status !== "PENDING") return c.json({ error: "This deposit was already reviewed." }, 400);
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(d.user_id).first<UserRow>();
  const updated = await c.env.DB.prepare("UPDATE deposits SET status='APPROVED', reviewed_at=? WHERE id=? AND status='PENDING'")
    .bind(now(), id)
    .run();
  if ((updated.meta?.changes || 0) === 0) return c.json({ error: "Already reviewed." }, 400);
  await credit(c.env, d.user_id, "deposit", d.amount);
  await c.env.DB.prepare("UPDATE transactions SET status='COMPLETED' WHERE reference = ?").bind(id).run();
  await notifyUser(c.env, d.user_id, {
    title: "Deposit credited 💰",
    body: `${money(d.amount)} has been added to your deposit balance.`,
    url: "/#/wallet",
    type: "wallet",
  });
  if (u) {
    await sendEmail(
      c.env,
      u.email,
      "GoalCron deposit credited",
      `<p>Hi ${u.name},</p><p>Your deposit of <b>${money(d.amount)}</b> has been confirmed and credited to your deposit balance.</p>`,
      { title: "Deposit credited", cta: { label: "Open GoalCron", url: `${c.env.APP_URL}/#/wallet` } },
    );
  }
  return c.json({ ok: true });
});

admin.post("/deposits/:id/reject", async (c) => {
  const id = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const d = await c.env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(id).first<any>();
  if (!d) return c.json({ error: "Deposit not found" }, 404);
  if (d.status !== "PENDING") return c.json({ error: "Already reviewed." }, 400);
  await c.env.DB.prepare("UPDATE deposits SET status='REJECTED', admin_note=?, reviewed_at=? WHERE id=?")
    .bind(String(b.reason || "Rejected by admin"), now(), id)
    .run();
  await c.env.DB.prepare("UPDATE transactions SET status='REJECTED' WHERE reference = ?").bind(id).run();
  await notifyUser(c.env, d.user_id, {
    title: "Deposit rejected",
    body: `Your deposit request for ${money(d.amount)} was rejected. ${b.reason ? "Reason: " + b.reason : ""}`,
    url: "/#/wallet",
    type: "wallet",
  });
  return c.json({ ok: true });
});

admin.get("/withdrawals", async (c) => {
  const status = c.req.query("status") || "ALL";
  const sql =
    status === "ALL"
      ? "SELECT w.*, u.name as user_name, u.email as user_email FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.created_at DESC LIMIT 200"
      : "SELECT w.*, u.name as user_name, u.email as user_email FROM withdrawals w JOIN users u ON u.id=w.user_id WHERE w.status=? ORDER BY w.created_at DESC LIMIT 200";
  const rows = status === "ALL" ? await c.env.DB.prepare(sql).all<any>() : await c.env.DB.prepare(sql).bind(status).all<any>();
  return c.json({ withdrawals: rows.results || [] });
});

admin.post("/withdrawals/:id/approve", async (c) => {
  const id = c.req.param("id");
  const w = await c.env.DB.prepare("SELECT * FROM withdrawals WHERE id = ?").bind(id).first<any>();
  if (!w) return c.json({ error: "Withdrawal not found" }, 404);
  if (w.status !== "PENDING") return c.json({ error: "Already reviewed." }, 400);
  const updated = await c.env.DB.prepare("UPDATE withdrawals SET status='PAID', reviewed_at=? WHERE id=? AND status='PENDING'")
    .bind(now(), id)
    .run();
  if ((updated.meta?.changes || 0) === 0) return c.json({ error: "Already reviewed." }, 400);
  await c.env.DB.prepare("UPDATE transactions SET status='COMPLETED' WHERE reference = ?").bind(id).run();
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(w.user_id).first<UserRow>();
  await notifyUser(c.env, w.user_id, {
    title: "Withdrawal paid ✅",
    body: `${money(w.amount)} has been sent to your ${w.network} address.`,
    url: "/#/wallet",
    type: "wallet",
  });
  if (u) {
    await sendEmail(
      c.env,
      u.email,
      "GoalCron withdrawal approved",
      `<p>Hi ${u.name},</p><p>Your withdrawal of <b>${money(w.amount)}</b> has been approved and paid.</p>
       <p>Network: ${w.network}<br>Address: <code>${w.address}</code></p>`,
      { title: "Withdrawal approved", cta: { label: "Open GoalCron", url: `${c.env.APP_URL}/#/wallet` } },
    );
  }
  return c.json({ ok: true });
});

admin.post("/withdrawals/:id/reject", async (c) => {
  const id = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const w = await c.env.DB.prepare("SELECT * FROM withdrawals WHERE id = ?").bind(id).first<any>();
  if (!w) return c.json({ error: "Withdrawal not found" }, 404);
  if (w.status !== "PENDING") return c.json({ error: "Already reviewed." }, 400);
  await c.env.DB.prepare("UPDATE withdrawals SET status='REJECTED', admin_note=?, reviewed_at=? WHERE id=?")
    .bind(String(b.reason || "Rejected by admin"), now(), id)
    .run();
  await c.env.DB.prepare("UPDATE transactions SET status='REFUNDED' WHERE reference = ?").bind(id).run();
  await credit(c.env, w.user_id, "withdrawal", w.amount);
  await notifyUser(c.env, w.user_id, {
    title: "Withdrawal rejected — funds returned",
    body: `${money(w.amount)} was returned to your withdrawal balance. ${b.reason ? "Reason: " + b.reason : ""}`,
    url: "/#/wallet",
    type: "wallet",
  });
  return c.json({ ok: true });
});

/* ------------------------------- SUPPORT ------------------------------- */

admin.get("/support/tickets", async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT t.*, u.name as user_name, u.email as user_email, u.telegram_linked,
       (SELECT message FROM support_messages m WHERE m.user_id = t.user_id ORDER BY created_at DESC LIMIT 1) as last_message
     FROM support_tickets t JOIN users u ON u.id = t.user_id
     ORDER BY t.last_message_at DESC LIMIT 200`,
  ).all<any>();
  return c.json({ tickets: rows.results || [] });
});

admin.get("/support/tickets/:userId", async (c) => {
  const userId = c.req.param("userId");
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!u) return c.json({ error: "User not found" }, 404);
  const msgs = await c.env.DB.prepare(
    "SELECT * FROM support_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 400",
  )
    .bind(userId)
    .all<any>();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE support_messages SET is_read = 1 WHERE user_id = ? AND sender_type = 'user'").bind(userId),
    c.env.DB.prepare("UPDATE support_tickets SET unread_admin_count = 0 WHERE user_id = ?").bind(userId),
  ]);
  const wallet = await getWallet(c.env, userId);
  const activeBets = await c.env.DB.prepare("SELECT COUNT(*) as c FROM bets WHERE user_id=? AND status='ACTIVE'")
    .bind(userId)
    .first<any>();
  const lastDeposit = await c.env.DB.prepare("SELECT amount, created_at FROM deposits WHERE user_id=? ORDER BY created_at DESC LIMIT 1")
    .bind(userId)
    .first<any>();
  const ticket = await c.env.DB.prepare("SELECT * FROM support_tickets WHERE user_id = ?").bind(userId).first<any>();
  return c.json({
    user: { ...publicUser(u, wallet), is_blocked: !!u.is_blocked },
    messages: (msgs.results || []).map((m) => ({ ...m, is_read: !!m.is_read })),
    ticket,
    active_bets: activeBets?.c || 0,
    last_deposit: lastDeposit || null,
  });
});

admin.post("/support/tickets/:userId/reply", async (c) => {
  const userId = c.req.param("userId");
  const b = await c.req.json().catch(() => ({}));
  const message = String(b.message || "").trim();
  if (!message) return c.json({ error: "Message is empty." }, 400);
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!u) return c.json({ error: "User not found" }, 404);
  const id = uid("msg_");
  await c.env.DB.prepare(
    "INSERT INTO support_messages (id, user_id, sender_type, message, created_at) VALUES (?,?, 'admin', ?, ?)",
  )
    .bind(id, userId, message, now())
    .run();
  await c.env.DB.prepare(
    `INSERT INTO support_tickets (id, user_id, status, last_message_at, unread_user_count, created_at)
     VALUES (?,?, 'open', ?, 1, ?)
     ON CONFLICT(user_id) DO UPDATE SET status='open', last_message_at=excluded.last_message_at,
       unread_user_count = unread_user_count + 1`,
  )
    .bind(uid("tk_"), userId, now(), now())
    .run();
  await setSetting(c.env, `typing:${userId}`, "0");
  await notifyUser(c.env, userId, { title: "Support replied", body: message.slice(0, 400), url: "/#/support", type: "admin" });
  return c.json({ ok: true, id });
});

admin.post("/support/typing/:userId", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  await setSetting(c.env, `typing:${c.req.param("userId")}`, b.typing ? String(now()) : "0");
  return c.json({ ok: true });
});

admin.post("/support/tickets/:userId/status", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const status = b.status === "closed" ? "closed" : "open";
  await c.env.DB.prepare(
    `INSERT INTO support_tickets (id, user_id, status, last_message_at, created_at) VALUES (?,?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET status = excluded.status`,
  )
    .bind(uid("tk_"), c.req.param("userId"), status, now(), now())
    .run();
  return c.json({ ok: true, status });
});

admin.post("/support/online", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  await setSetting(c.env, "support_online", b.online ? "1" : "0");
  return c.json({ ok: true, online: !!b.online });
});

/* ------------------------------- SETTINGS + API HEALTH ------------------------------- */

admin.get("/settings", async (c) => {
  const s = await getSettings(c.env);
  const out: Record<string, any> = { ...s };
  for (const k of SENSITIVE) {
    const v = s[k] || "";
    out[k] = "";
    out[k + "_set"] = !!v;
  }
  out.api_key_1_set = !!(s.api_football_key_1 || c.env.API_FOOTBALL_KEY_1);
  out.api_key_2_set = !!(s.api_football_key_2 || c.env.API_FOOTBALL_KEY_2);
  out.email_provider_set = !!(s.brevo_api_key || c.env.BREVO_API_KEY || c.env.EMAIL_API_KEY);
  return c.json({ settings: out });
});

admin.patch("/settings", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const allowed = new Set([
    "min_deposit", "min_withdrawal", "referral_bonus", "current_season", "fallback_season",
    "deposit_network", "deposit_address", "withdrawal_networks", "verification_email", "verification_telegram",
    "live_cache_seconds", "fixtures_cache_seconds", "settlement_cache_seconds", "large_win_threshold",
    "email_enabled", "push_enabled", "telegram_enabled", "signup_bonus", "support_offline_note",
    "email_from", "support_online", "brevo_api_key", "api_football_key_1", "api_football_key_2",
  ]);
  for (const [k, v] of Object.entries(b)) {
    if (!allowed.has(k)) continue;
    if (v === "" && SENSITIVE.has(k)) continue;
    await setSetting(c.env, k, String(v));
  }
  return c.json({ ok: true });
});

admin.post("/email-test", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const to = String(b.email || "palitodev3@yahoo.com");
  const r = await sendEmail(
    c.env,
    to,
    "GoalCron email test",
    "<p>This is a test email from your GoalCron deployment. Email delivery is working.</p>",
    { title: "Email delivery working", cta: { label: "Open GoalCron", url: c.env.APP_URL } },
  );
  return c.json({ ok: r.ok, provider: r.provider || null, error: r.error || null, to });
});

admin.get("/api-health", async (c) => c.json(await apiHealth(c.env)));

admin.post("/api-health/test", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const which = Number(b.key) === 2 ? 2 : 1;
  const s = await getSettings(c.env);
  const key = which === 2 ? s.api_football_key_2 || c.env.API_FOOTBALL_KEY_2 : s.api_football_key_1 || c.env.API_FOOTBALL_KEY_1;
  if (!key) return c.json({ ok: false, error: `Key ${which} is not configured.` }, 400);
  try {
    const res = await fetch("https://v3.football.api-sports.io/status", {
      headers: { "x-apisports-key": key, "x-rapidapi-host": "v3.football.api-sports.io" },
    });
    const data: any = await res.json();
    const info = data?.response || {};
    const ok = res.ok && !data?.errors?.plan && !!info?.account;
    await c.env.DB.prepare(
      `INSERT INTO api_key_state (key_name, status, last_success_at, last_error, last_error_at, remaining)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(key_name) DO UPDATE SET status=excluded.status,
         last_success_at=COALESCE(excluded.last_success_at, api_key_state.last_success_at),
         last_error=excluded.last_error, last_error_at=excluded.last_error_at, remaining=excluded.remaining`,
    )
      .bind(
        `API_FOOTBALL_KEY_${which}`,
        ok ? "WORKING" : "FAILED",
        ok ? now() : null,
        ok ? "" : JSON.stringify(data?.errors || data).slice(0, 300),
        ok ? null : now(),
        info?.requests?.limit_day !== undefined ? Math.max(0, info.requests.limit_day - info.requests.current) : null,
      )
      .run();
    return c.json({
      ok,
      key: which,
      status: res.status,
      plan: info?.subscription?.plan || null,
      requests: info?.requests || null,
      errors: data?.errors || null,
    });
  } catch (e: any) {
    return c.json({ ok: false, error: String(e?.message || e) }, 500);
  }
});

admin.post("/api-health/switch", async (c) => {
  const s = await getSettings(c.env);
  const next = ((s.primary_key || "1") === "1" ? "2" : "1");
  await setSetting(c.env, "primary_key", next);
  await setSetting(c.env, "last_key_switch_at", String(now()));
  return c.json({ ok: true, primary_key: next });
});

admin.get("/api-logs", async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM api_logs ORDER BY id DESC LIMIT 100").all<any>();
  return c.json({ logs: rows.results || [] });
});

admin.get("/transactions", async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT t.*, u.name as user_name, u.email as user_email FROM transactions t JOIN users u ON u.id=t.user_id
     ORDER BY t.created_at DESC LIMIT 200`,
  ).all<any>();
  return c.json({ transactions: rows.results || [] });
});

admin.get("/admin-events", async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM admin_events ORDER BY created_at DESC LIMIT 50").all<any>();
  await c.env.DB.prepare("UPDATE admin_events SET is_read = 1").run();
  return c.json({ events: rows.results || [] });
});

admin.post("/settle", async (c) => {
  const { settleBets } = await import("./bets");
  const r = await settleBets(c.env);
  return c.json({ ok: true, ...r });
});

admin.post("/refresh-upcoming", async (c) => {
  const { refreshUpcoming } = await import("./football");
  await refreshUpcoming(c.env, 3, true);
  const count = await c.env.DB.prepare("SELECT COUNT(*) as c FROM matches_cache WHERE status_short='NS' AND kickoff > ?").bind(now()).first<any>();
  return c.json({ ok: true, upcoming: count?.c || 0 });
});

admin.post("/refresh", async (c) => {
  const r = await refreshLive(c.env, true);
  return c.json({ ok: true, stale: r.stale, count: r.data?.response?.length || 0, error: r.error || null });
});

/* ------------------------------- PAYMENT METHODS ------------------------------- */

admin.get("/payment-methods", async (c) => {
  const kind = c.req.query("kind") as "deposit" | "withdraw" | undefined;
  return c.json({ methods: await listPaymentMethods(c.env, kind, false) });
});

admin.post("/payment-methods", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  try {
    const id = await createPaymentMethod(c.env, b);
    return c.json({ ok: true, id });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

admin.patch("/payment-methods/:id", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  try {
    await updatePaymentMethod(c.env, c.req.param("id"), b);
    return c.json({ ok: true });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

admin.delete("/payment-methods/:id", async (c) => {
  await deletePaymentMethod(c.env, c.req.param("id"));
  return c.json({ ok: true });
});

/* ------------------------------- VIRTUAL ------------------------------- */

admin.get("/virtual/overview", async (c) => c.json({ leagues: await virtualOverview(c.env) }));

admin.get("/virtual/teams", async (c) => {
  const league = c.req.query("league") || "";
  const search = String(c.req.query("search") || "").trim();
  const rows = search
    ? await c.env.DB.prepare("SELECT * FROM virtual_teams WHERE name LIKE ? ORDER BY league_id, points DESC, name LIMIT 500")
        .bind(`%${search}%`)
        .all<any>()
    : league
      ? await c.env.DB.prepare("SELECT * FROM virtual_teams WHERE league_id = ? ORDER BY points DESC, name LIMIT 500").bind(league).all<any>()
      : await c.env.DB.prepare("SELECT * FROM virtual_teams ORDER BY league_id, points DESC, name LIMIT 500").all<any>();
  return c.json({ teams: rows.results || [] });
});

admin.patch("/virtual/teams/:id", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const current = await c.env.DB.prepare("SELECT * FROM virtual_teams WHERE id = ?").bind(c.req.param("id")).first<any>();
  if (!current) return c.json({ error: "Team not found" }, 404);
  const name = b.name !== undefined ? String(b.name).trim() : current.name;
  const attack = b.attack !== undefined ? Math.max(50, Math.min(99, Number(b.attack))) : current.attack;
  const defense = b.defense !== undefined ? Math.max(50, Math.min(99, Number(b.defense))) : current.defense;
  const color = b.color !== undefined ? String(b.color) : current.color;
  const active = b.active !== undefined ? (b.active ? 1 : 0) : current.active;
  await c.env.DB.prepare("UPDATE virtual_teams SET name=?, attack=?, defense=?, color=?, active=? WHERE id=?")
    .bind(name, attack, defense, color, active, c.req.param("id"))
    .run();
  return c.json({ ok: true });
});

admin.post("/virtual/refresh", async (c) => {
  const settled = await settleVirtualBets(c.env);
  return c.json({ ok: true, ...settled, leagues: await virtualOverview(c.env) });
});

admin.post("/virtual/settle", async (c) => {
  const r = await settleVirtualBets(c.env);
  return c.json({ ok: true, ...r });
});

/* ------------------------------- ANALYTICS ------------------------------- */

admin.get("/analytics", async (c) => {
  const { analytics } = await import("./analytics");
  const days = Math.max(7, Math.min(90, Number(c.req.query("days") || 30)));
  return c.json(await analytics(c.env, days));
});

/* ------------------------------- ANNOUNCEMENTS ------------------------------- */

admin.get("/announcements", async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM announcements ORDER BY created_at DESC LIMIT 50").all<any>();
  return c.json({ announcements: rows.results || [] });
});

admin.post("/announcements", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const title = String(b.title || "").trim();
  const message = String(b.message || "").trim();
  const via = ["push_telegram", "email", "both"].includes(String(b.send_via)) ? String(b.send_via) : "push_telegram";
  if (!title || !message) return c.json({ error: "Title and message are required." }, 400);
  const id = uid("ann_");
  await c.env.DB.prepare(
    "INSERT INTO announcements (id, title, message, send_via, created_at) VALUES (?,?,?,?,?)",
  )
    .bind(id, title, message, via, now())
    .run();
  const users = await c.env.DB.prepare("SELECT * FROM users WHERE is_blocked = 0 AND role = 'user'").all<UserRow>();
  let pushCount = 0;
  let emailCount = 0;
  for (const u of users.results || []) {
    if (via !== "email") {
      await notifyUser(c.env, u.id, { title, body: message, url: "/#/home", type: "announcement" });
      pushCount++;
    }
    if (via !== "push_telegram") {
      const r = await sendEmail(c.env, u.email, title, `<p>${escapeText(message).replace(/\n/g, "<br>")}</p>`, {
        title,
        cta: { label: "Open GoalCron", url: `${c.env.APP_URL}/#/home` },
      });
      if (r.ok) emailCount++;
    }
  }
  return c.json({ ok: true, id, recipients: (users.results || []).length, push_telegram: pushCount, emails: emailCount });
});

function escapeText(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
