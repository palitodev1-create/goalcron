import { Hono } from "hono";
import type { Env } from "./types";
import { json, now } from "./lib";
import { getSettings, getWallet } from "./db";
import { listPaymentMethods } from "./payments";
import { auth, profile, sessionUser } from "./auth";
import { wallet, matches, bets, support, push, publicApi } from "./routes";
import { admin } from "./admin";
import { virtualApi } from "./virtual-routes";
import { handleTelegramUpdate } from "./telegram-webhook";
import { runCron } from "./cron";
import { apiHealth } from "./football";

const app = new Hono<{ Bindings: Env }>();

app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "SAMEORIGIN");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});

app.get("/api/health", (c) =>
  c.json({ ok: true, app: "GoalCron", time: now(), version: "1.0.0" }),
);

app.get("/api/config", async (c) => {
  const s = await getSettings(c.env);
  const [depositMethods, withdrawMethods] = await Promise.all([
    listPaymentMethods(c.env, "deposit", true),
    listPaymentMethods(c.env, "withdraw", true),
  ]);
  return c.json({
    app_name: "GoalCron",
    tagline: "Bet On Every Goal, Live.",
    telegram_username: c.env.TELEGRAM_BOT_USERNAME,
    telegram_enabled: s.verification_telegram === "1",
    email_enabled: s.verification_email === "1",
    vapid_public_key: c.env.VAPID_PUBLIC_KEY || "",
    min_deposit: Number(s.min_deposit),
    min_withdrawal: Number(s.min_withdrawal),
    deposit_network: s.deposit_network,
    deposit_address: s.deposit_address,
    withdrawal_networks: s.withdrawal_networks.split(",").map((x: string) => x.trim()).filter(Boolean),
    deposit_methods: depositMethods.map((m) => ({ id: m.id, name: m.name, network: m.network, address: m.address || "", details: m.details || "" })),
    withdraw_methods: withdrawMethods.map((m) => ({ id: m.id, name: m.name, network: m.network })),
    support_online: s.support_online === "1",
    season: s.current_season,
    referral_bonus: Number(s.referral_bonus) || 0,
  });
});

app.get("/api/status", async (c) => {
  const health = await apiHealth(c.env);
  return c.json({ ok: true, api: health, time: now() });
});

app.route("/api/auth", auth);
app.route("/api/profile", profile);
app.route("/api/wallet", wallet);
app.route("/api/bets", bets);
app.route("/api/support", support);
app.route("/api/push", push);
app.route("/api/admin", admin);
app.route("/api/virtual", virtualApi);

app.post("/api/telegram/webhook", async (c) => {
  const secret = c.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret) {
    const got = c.req.header("x-telegram-bot-api-secret-token");
    if (got !== secret) return c.json({ ok: false }, 401);
  }
  const update = await c.req.json().catch(() => null);
  if (update) {
    try {
      await handleTelegramUpdate(c.env, update);
    } catch (e) {
      console.error("telegram update failed", e);
    }
  }
  return c.json({ ok: true });
});

app.route("/api", publicApi);

// authenticated wallet data convenience endpoint
app.get("/api/me", async (c) => {
  const user = await sessionUser(c.env, c.req.raw);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const w = await getWallet(c.env, user.id);
  const { publicUser } = await import("./lib");
  return c.json({ user: publicUser(user, w) });
});

app.notFound(async (c) => {
  if (c.req.path.startsWith("/api/")) return c.json({ error: "Not found" }, 404);
  return c.env.ASSETS.fetch(c.req.raw);
});

app.onError((err, c) => {
  console.error("unhandled", err);
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
  return c.text("GoalCron is temporarily unavailable.", 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runCron(env));
  },
};
