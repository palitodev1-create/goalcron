import { Hono } from "hono";
import type { Env, UserRow } from "./types";
import {
  isEmail,
  isPhone,
  issueSession,
  money,
  now,
  publicUser,
  randomCode,
  readUser,
  uid,
  verifyPassword,
  hashPassword,
} from "./lib";
import { getSettings, getWallet, ensureWallet, findByEmail, setSetting, credit, logTx } from "./db";
import { activeWithdrawNetworks } from "./payments";
import { sendEmail, verificationEmail } from "./email";
import { tgSend, BRAND } from "./telegram";
import { notifyAdmins, notifyUser } from "./notify";

export const auth = new Hono<{ Bindings: Env }>();

export async function sessionUser(env: Env, req: Request): Promise<UserRow | null> {
  return readUser(env, req);
}

function validReferralCode(code: string): string {
  return code.trim().toUpperCase();
}

export function makeReferralCode(name: string): string {
  const base = (name.replace(/[^a-zA-Z]/g, "").slice(0, 4) || "GC").toUpperCase();
  return base + Math.random().toString(36).slice(2, 7).toUpperCase();
}

async function createVerification(env: Env, user: UserRow, method: string, purpose = "signup") {
  const code = randomCode();
  await env.DB.prepare(
    "INSERT INTO verification_codes (id, user_id, code, method, purpose, expires_at, created_at) VALUES (?,?,?,?,?,?,?)",
  )
    .bind(uid("vc_"), user.id, code, method, purpose, now() + 600, now())
    .run();
  return code;
}

async function createResetCode(env: Env, user: UserRow, method: string) {
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) as c FROM verification_codes WHERE user_id = ? AND purpose = 'reset' AND created_at > ?",
  ).bind(user.id, now() - 600).first<{ c: number }>();
  if ((recent?.c || 0) >= 3) return { error: "Maximum 3 reset codes per 10 minutes. Please wait." };
  const last = await env.DB.prepare(
    "SELECT created_at FROM verification_codes WHERE user_id = ? AND purpose = 'reset' ORDER BY created_at DESC LIMIT 1",
  ).bind(user.id).first<{ created_at: number }>();
  if (last && now() - last.created_at < 60) {
    return { error: `Please wait ${60 - (now() - last.created_at)} seconds before requesting another code.` };
  }
  const code = await createVerification(env, user, method, "reset");
  let delivered = await deliverCode(env, user, method, code);
  if (!delivered.ok && method === "email" && user.telegram_linked && user.telegram_chat_id) {
    const ok = await tgSend(
      env,
      user.telegram_chat_id,
      `${BRAND}\n<b>Your GoalCron password reset code</b>\n\n<code>${code}</code>\n\nExpires in 10 minutes.`,
    );
    if (ok) delivered = { ok: true, needs_link: false, message: "Code sent to Telegram (email delivery is unavailable)." };
  }
  return { code, delivered };
}

async function deliverCode(env: Env, user: UserRow, method: string, code: string) {
  if (method === "telegram") {
    if (!user.telegram_linked || !user.telegram_chat_id) {
      return { ok: false, needs_link: true, message: "Link Telegram first, then tap Resend Code." };
    }
    const ok = await tgSend(
      env,
      user.telegram_chat_id,
      `${BRAND}\n<b>Your GoalCron verification code</b>\n\n<code>${code}</code>\n\nExpires in 10 minutes.`,
    );
    return { ok, needs_link: false, message: ok ? "Code sent to Telegram." : "Telegram delivery failed." };
  }
  const tpl = verificationEmail(code, user.name);
  const r = await sendEmail(env, user.email, tpl.subject, tpl.html, { title: tpl.title });
  return {
    ok: r.ok,
    needs_link: false,
    message: r.ok
      ? "Code sent to your email."
      : "We couldn't send the email code right now. Tap “Verify via Telegram instead” to continue.",
  };
}

auth.post("/signup", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const settings = await getSettings(c.env);
  const name = String(b.name || "").trim();
  const email = String(b.email || "").trim().toLowerCase();
  const phone = String(b.phone || "").trim();
  const country = String(b.country || "").trim();
  const password = String(b.password || "");
  const referral = String(b.referral_code || "").trim();
  let method = b.verification_method === "telegram" ? "telegram" : "email";

  if (name.length < 2) return c.json({ error: "Enter your full name." }, 400);
  if (!isEmail(email)) return c.json({ error: "Enter a valid email address." }, 400);
  if (!isPhone(phone)) return c.json({ error: "Enter a valid phone number." }, 400);
  if (country.length < 2) return c.json({ error: "Select your country." }, 400);
  if (password.length < 6) return c.json({ error: "Password must be at least 6 characters." }, 400);
  if (await findByEmail(c.env, email)) return c.json({ error: "An account with this email already exists." }, 409);

  if (settings.verification_email !== "1" && settings.verification_telegram !== "1") {
    method = "none";
  } else if (method === "telegram" && settings.verification_telegram !== "1") {
    method = "email";
  } else if (method === "email" && settings.verification_email !== "1") {
    method = "telegram";
  }

  let referrer: UserRow | null = null;
  if (referral) {
    referrer = await c.env.DB.prepare("SELECT * FROM users WHERE referral_code = ?")
      .bind(validReferralCode(referral))
      .first<UserRow>();
    if (!referrer) return c.json({ error: "Referral code not found. Remove it or enter a valid code." }, 400);
  }

  const id = uid("usr_");
  let refCode = makeReferralCode(name);
  for (let i = 0; i < 5; i++) {
    const exists = await c.env.DB.prepare("SELECT id FROM users WHERE referral_code = ?").bind(refCode).first();
    if (!exists) break;
    refCode = makeReferralCode(name);
  }

  const pwHash = await hashPassword(password);
  await c.env.DB.prepare(
    `INSERT INTO users (id, name, email, phone, country, password_hash, role, referral_code, referred_by,
      is_verified, verification_method, created_at)
     VALUES (?,?,?,?,?,?, 'user', ?, ?, 0, ?, ?)`,
  )
    .bind(id, name, email, phone, country, pwHash, refCode, referrer?.id || null, method, now())
    .run();
  await ensureWallet(c.env, id);
  await notifyAdmins(c.env, `New user signed up: ${name} (${email}) from ${country}.`);

  if (referrer) {
    await c.env.DB.prepare(
      "INSERT INTO referrals (id, referrer_id, referee_id, bonus, status, created_at) VALUES (?,?,?,?, 'PENDING', ?)",
    )
      .bind(uid("ref_"), referrer.id, id, Number(settings.referral_bonus) || 0, now())
      .run();
    // pending bonus is credited on verification
  }

  const user = (await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>())!;
  let codeMsg = "Verification is disabled by the administrator. You can log in now.";
  if (method !== "none") {
    const code = await createVerification(c.env, user, method);
    const delivered = await deliverCode(c.env, user, method, code);
    codeMsg = delivered.message;
  } else {
    await c.env.DB.prepare("UPDATE users SET is_verified = 1 WHERE id = ?").bind(id).run();
  }

  return c.json({
    ok: true,
    user_id: id,
    email,
    verification_method: method,
    telegram_username: c.env.TELEGRAM_BOT_USERNAME,
    message: codeMsg,
    needs_telegram_link: method === "telegram",
  });
});

auth.post("/resend-code", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const settings = await getSettings(c.env);
  const user = await findByEmail(c.env, email);
  if (!user) return c.json({ error: "Account not found." }, 404);
  if (user.is_verified) return c.json({ error: "This account is already verified. Please log in." }, 400);

  const recent = await c.env.DB.prepare(
    "SELECT COUNT(*) as c FROM verification_codes WHERE user_id = ? AND created_at > ?",
  )
    .bind(user.id, now() - 600)
    .first<{ c: number }>();
  if ((recent?.c || 0) >= 3) return c.json({ error: "Maximum 3 codes per 10 minutes. Please wait." }, 429);
  const requested = String(b.method || "") === "telegram" ? "telegram" : "";
  const switching = !!requested && requested !== user.verification_method;
  const last = await c.env.DB.prepare(
    "SELECT created_at FROM verification_codes WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
  )
    .bind(user.id)
    .first<{ created_at: number }>();
  if (!switching && last && now() - last.created_at < 60) {
    return c.json({ error: `Please wait ${60 - (now() - last.created_at)} seconds before resending.` }, 429);
  }

  let method = requested || (user.verification_method === "telegram" ? "telegram" : "email");
  if (method === "telegram" && settings.verification_telegram !== "1") {
    return c.json({ error: "Telegram verification is disabled by the administrator." }, 400);
  }
  if (requested && requested !== user.verification_method) {
    await c.env.DB.prepare("UPDATE users SET verification_method = ? WHERE id = ?").bind(requested, user.id).run();
  }
  const code = await createVerification(c.env, user, method);
  const delivered = await deliverCode(c.env, user, method, code);
  return c.json({ ok: delivered.ok, message: delivered.message, needs_telegram_link: delivered.needs_link, verification_method: method });
});

auth.post("/verify", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const code = String(b.code || "").trim();
  const user = await findByEmail(c.env, email);
  if (!user) return c.json({ error: "Account not found." }, 404);
  if (user.is_verified) return c.json({ ok: true, message: "Already verified." });

  const row = await c.env.DB.prepare(
    "SELECT * FROM verification_codes WHERE user_id = ? AND code = ? AND used = 0 AND purpose = 'signup' ORDER BY created_at DESC LIMIT 1",
  )
    .bind(user.id, code)
    .first<any>();
  if (!row) return c.json({ error: "Incorrect verification code." }, 400);
  if (row.expires_at < now()) return c.json({ error: "This code has expired. Tap Resend Code." }, 400);

  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE verification_codes SET used = 1 WHERE id = ?").bind(row.id),
    c.env.DB.prepare("UPDATE users SET is_verified = 1 WHERE id = ?").bind(user.id),
  ]);

  // referral bonus on verification
  const ref = await c.env.DB.prepare("SELECT * FROM referrals WHERE referee_id = ? AND status = 'PENDING'")
    .bind(user.id)
    .first<any>();
  if (ref && ref.bonus > 0) {
    await credit(c.env, ref.referrer_id, "withdrawal", ref.bonus);
    await c.env.DB.prepare("UPDATE referrals SET status = 'CREDITED' WHERE id = ?").bind(ref.id).run();
    await logTx(c.env, ref.referrer_id, "REFERRAL_BONUS", ref.bonus, "withdrawal", "COMPLETED", ref.id, "Referral bonus");
    await notifyUser(c.env, ref.referrer_id, {
      title: "Referral bonus 🎁",
      body: `You earned ${money(ref.bonus)} because your referral verified their account.`,
      url: "/#/wallet",
      type: "wallet",
    });
  }

  const fresh = (await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>())!;
  const token = await issueSession(c.env, fresh);
  const wallet = await getWallet(c.env, user.id);
  return c.json({ ok: true, token, user: publicUser(fresh, wallet) });
});

auth.post("/login", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  const user = await findByEmail(c.env, email);
  if (!user) return c.json({ error: "Invalid email or password." }, 401);
  if (!(await verifyPassword(password, user.password_hash))) {
    return c.json({ error: "Invalid email or password." }, 401);
  }
  if (user.is_blocked) return c.json({ error: "This account has been blocked. Contact support." }, 403);
  if (!user.is_verified) {
    return c.json(
      {
        error: "Please verify your account first.",
        needs_verification: true,
        email: user.email,
        verification_method: user.verification_method,
        telegram_username: c.env.TELEGRAM_BOT_USERNAME,
        needs_telegram_link: user.verification_method === "telegram" && !user.telegram_linked,
      },
      403,
    );
  }
  await c.env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(now(), user.id).run();
  const token = await issueSession(c.env, user);
  const wallet = await getWallet(c.env, user.id);
  return c.json({ ok: true, token, user: publicUser(user, wallet) });
});

auth.post("/forgot-password", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const user = await findByEmail(c.env, email);
  if (user) {
    const token = uid("rst_");
    await c.env.DB.prepare(
      "INSERT INTO password_resets (token, user_id, expires_at, created_at) VALUES (?,?,?,?)",
    )
      .bind(token, user.id, now() + 3600, now())
      .run();
    const link = `${c.env.APP_URL}/#/reset?token=${token}`;
    await sendEmail(
      c.env,
      user.email,
      "Reset your GoalCron password",
      `<p>Hi ${user.name},</p><p>Click the button below to choose a new password. This link expires in 1 hour.</p>`,
      { title: "Password reset", cta: { label: "Reset password", url: link } },
    );
  }
  return c.json({ ok: true, message: "If that email exists, a reset link has been sent." });
});

auth.post("/reset-password", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const token = String(b.token || "");
  const password = String(b.password || "");
  if (password.length < 6) return c.json({ error: "Password must be at least 6 characters." }, 400);
  const row = await c.env.DB.prepare("SELECT * FROM password_resets WHERE token = ? AND used = 0")
    .bind(token)
    .first<any>();
  if (!row || row.expires_at < now()) return c.json({ error: "This reset link is invalid or expired." }, 400);
  const hash = await hashPassword(password);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(hash, row.user_id),
    c.env.DB.prepare("UPDATE password_resets SET used = 1 WHERE token = ?").bind(token),
  ]);
  return c.json({ ok: true, message: "Password updated. You can now log in." });
});

auth.post("/forgot-password-code", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const method = b.method === "telegram" ? "telegram" : "email";
  const user = await findByEmail(c.env, email);
  const generic = { ok: true, message: "If that account exists, a 6-digit reset code has been sent." };
  if (!user) return c.json(generic);
  if (method === "telegram" && !user.telegram_linked) {
    return c.json({ ok: false, error: "Telegram is not linked to this account. Use email instead.", needs_telegram_link: true }, 400);
  }
  const r = await createResetCode(c.env, user, method);
  if (r.error) return c.json({ error: r.error }, 429);
  if (!r.delivered?.ok) {
    return c.json({ ok: false, error: "We could not deliver the code. Use Telegram or try again shortly.", needs_telegram_link: r.delivered?.needs_link }, 400);
  }
  return c.json({ ...generic, method, message: r.delivered?.message || "A 6-digit reset code has been sent." });
});

auth.post("/reset-password-code", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const code = String(b.code || "").trim();
  const password = String(b.password || "");
  if (password.length < 6) return c.json({ error: "Password must be at least 6 characters." }, 400);
  const user = await findByEmail(c.env, email);
  if (!user) return c.json({ error: "Invalid code or account." }, 400);
  const row = await c.env.DB.prepare(
    "SELECT * FROM verification_codes WHERE user_id = ? AND code = ? AND used = 0 AND purpose = 'reset' ORDER BY created_at DESC LIMIT 1",
  ).bind(user.id, code).first<any>();
  if (!row) return c.json({ error: "Incorrect reset code." }, 400);
  if (row.expires_at < now()) return c.json({ error: "This code has expired. Request a new one." }, 400);
  const hash = await hashPassword(password);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(hash, user.id),
    c.env.DB.prepare("UPDATE verification_codes SET used = 1 WHERE id = ?").bind(row.id),
  ]);
  return c.json({ ok: true, message: "Password updated. You can now log in." });
});

export const profile = new Hono<{ Bindings: Env }>();

profile.use("*", async (c, next) => {
  const user = await sessionUser(c.env, c.req.raw);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  c.set("user" as never, user as never);
  await next();
});

function currentUser(c: any): UserRow {
  return c.get("user");
}

profile.post("/avatar", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  const image = typeof b.image === "string" ? b.image : "";
  if (!image) return c.json({ error: "Choose an image first." }, 400);
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(image)) return c.json({ error: "Invalid image format." }, 400);
  if (image.length > 300000) return c.json({ error: "Image is too large. Use an image under 200KB." }, 400);
  await c.env.DB.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").bind(image, user.id).run();
  const fresh = (await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>())!;
  return c.json({ ok: true, user: publicUser(fresh, await getWallet(c.env, user.id)) });
});

profile.post("/withdrawal-pin", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  const pin = String(b.pin || "").trim();
  const password = String(b.password || "");
  if (!/^[0-9]{4,6}$/.test(pin)) return c.json({ error: "PIN must be 4 to 6 digits." }, 400);
  if (!(await verifyPassword(password, user.password_hash))) {
    return c.json({ error: "Your account password is incorrect." }, 400);
  }
  const hash = await hashPassword(pin);
  await c.env.DB.prepare("UPDATE users SET withdrawal_pin_hash = ?, withdrawal_pin_at = ? WHERE id = ?")
    .bind(hash, now(), user.id)
    .run();
  return c.json({ ok: true, message: "Withdrawal PIN saved." });
});

profile.post("/password-code", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  const method = b.method === "telegram" ? "telegram" : "email";
  if (method === "telegram" && !user.telegram_linked) {
    return c.json({ error: "Telegram is not linked to your account. Use email instead.", needs_telegram_link: true }, 400);
  }
  const r = await createResetCode(c.env, user, method);
  if (r.error) return c.json({ error: r.error }, 429);
  if (!r.delivered?.ok) return c.json({ error: "We could not deliver the code. Try another method.", needs_telegram_link: r.delivered?.needs_link }, 400);
  return c.json({ ok: true, message: r.delivered?.message || `Reset code sent via ${method}.` });
});

profile.post("/reset-password-code", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  const code = String(b.code || "").trim();
  const password = String(b.password || "");
  if (password.length < 6) return c.json({ error: "Password must be at least 6 characters." }, 400);
  const row = await c.env.DB.prepare(
    "SELECT * FROM verification_codes WHERE user_id = ? AND code = ? AND used = 0 AND purpose = 'reset' ORDER BY created_at DESC LIMIT 1",
  ).bind(user.id, code).first<any>();
  if (!row) return c.json({ error: "Incorrect reset code." }, 400);
  if (row.expires_at < now()) return c.json({ error: "This code has expired." }, 400);
  const hash = await hashPassword(password);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(hash, user.id),
    c.env.DB.prepare("UPDATE verification_codes SET used = 1 WHERE id = ?").bind(row.id),
  ]);
  return c.json({ ok: true, message: "Password updated." });
});

profile.get("/me", async (c) => {
  const user = currentUser(c);
  const wallet = await getWallet(c.env, user.id);
  return c.json({ user: publicUser(user, wallet) });
});

profile.patch("/profile", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  const fields: string[] = [];
  const vals: any[] = [];
  if (typeof b.name === "string" && b.name.trim().length >= 2) {
    fields.push("name = ?");
    vals.push(b.name.trim());
  }
  if (typeof b.phone === "string" && isPhone(b.phone)) {
    fields.push("phone = ?");
    vals.push(b.phone.trim());
  }
  if (typeof b.country === "string" && b.country.trim().length >= 2) {
    fields.push("country = ?");
    vals.push(b.country.trim());
  }
  if (fields.length) {
    await c.env.DB.prepare(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`).bind(...vals, user.id).run();
  }
  const fresh = (await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>())!;
  return c.json({ ok: true, user: publicUser(fresh, await getWallet(c.env, user.id)) });
});

profile.post("/withdrawal-method", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  const network = String(b.network || "").trim();
  const address = String(b.address || "").trim();
  const allowed = await activeWithdrawNetworks(c.env);
  if (!network || (allowed.length && !allowed.includes(network))) {
    return c.json({ error: "Choose a supported crypto network." }, 400);
  }
  if (address.length < 10 || address.length > 200 || !/^[a-zA-Z0-9:_\-]+$/.test(address)) {
    return c.json({ error: "Enter a valid wallet address." }, 400);
  }
  await c.env.DB.prepare("UPDATE users SET withdrawal_network = ?, withdrawal_address = ? WHERE id = ?")
    .bind(network, address, user.id)
    .run();
  return c.json({ ok: true, message: "Withdrawal method saved." });
});

profile.post("/notifications", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  const map: Record<string, string> = {
    bets: "notify_bets",
    matches: "notify_matches",
    wallet: "notify_wallet",
    admin: "notify_admin",
    announcements: "notify_announcements",
  };
  const sets: string[] = [];
  const vals: any[] = [];
  for (const [k, col] of Object.entries(map)) {
    if (typeof b[k] === "boolean") {
      sets.push(`${col} = ?`);
      vals.push(b[k] ? 1 : 0);
    }
  }
  if (sets.length) {
    await c.env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, user.id).run();
  }
  const fresh = (await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>())!;
  return c.json({ ok: true, user: publicUser(fresh) });
});

profile.post("/change-password", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  if (!(await verifyPassword(String(b.current_password || ""), user.password_hash))) {
    return c.json({ error: "Current password is incorrect." }, 400);
  }
  if (String(b.new_password || "").length < 6) return c.json({ error: "New password is too short." }, 400);
  const hash = await hashPassword(String(b.new_password));
  await c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(hash, user.id).run();
  return c.json({ ok: true, message: "Password changed." });
});

profile.get("/notifications", async (c) => {
  const user = currentUser(c);
  const rows = await c.env.DB.prepare(
    "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60",
  )
    .bind(user.id)
    .all<any>();
  const unread = await c.env.DB.prepare("SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0")
    .bind(user.id)
    .first<{ c: number }>();
  return c.json({ notifications: rows.results || [], unread: unread?.c || 0 });
});

profile.post("/notifications/read", async (c) => {
  const user = currentUser(c);
  const b = await c.req.json().catch(() => ({}));
  if (b.id) {
    await c.env.DB.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?").bind(b.id, user.id).run();
  } else {
    await c.env.DB.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").bind(user.id).run();
  }
  return c.json({ ok: true });
});
