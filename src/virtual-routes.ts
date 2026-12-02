import { Hono } from "hono";
import type { Env } from "./types";
import { readUser } from "./lib";
import { placeVirtualBet, settleVirtualBets, virtualBetsForUser, virtualLeagues, virtualMatches, virtualTeams } from "./virtual";

export const virtualApi = new Hono<{ Bindings: Env }>();

virtualApi.get("/leagues", async (c) => c.json({ leagues: await virtualLeagues(c.env) }));

virtualApi.get("/teams", async (c) => {
  const league = c.req.query("league") || undefined;
  return c.json({ teams: await virtualTeams(c.env, league) });
});

virtualApi.get("/matches", async (c) => {
  const out = await virtualMatches(c.env, {
    league: c.req.query("league") || undefined,
    team: c.req.query("team") || undefined,
    search: c.req.query("search") || undefined,
    sort: c.req.query("sort") || undefined,
    page: Number(c.req.query("page") || 1),
    limit: Number(c.req.query("limit") || 20),
  });
  return c.json(out);
});

virtualApi.post("/bets/place", async (c) => {
  const user = await readUser(c.env, c.req.raw);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const b = await c.req.json().catch(() => ({}));
  try {
    const bet = await placeVirtualBet(c.env, user, {
      plan_id: String(b.plan_id || ""),
      selections: Array.isArray(b.selections) ? b.selections : [],
      capital: Number(b.capital),
      pay_from: b.pay_from === "withdrawal" ? "withdrawal" : "deposit",
    });
    return c.json({ ok: true, bet, message: "Virtual bet placed." });
  } catch (e: any) {
    return c.json({ error: String(e?.message || "Could not place virtual bet") }, 400);
  }
});

virtualApi.get("/bets/my", async (c) => {
  const user = await readUser(c.env, c.req.raw);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const bets = await virtualBetsForUser(c.env, user.id, c.req.query("status") || "ALL");
  return c.json({
    bets,
    counts: {
      active: bets.filter((b: any) => b.status === "ACTIVE").length,
      won: bets.filter((b: any) => b.status === "WON").length,
      lost: bets.filter((b: any) => b.status === "LOST").length,
    },
  });
});

virtualApi.post("/bets/settle", async (c) => {
  const user = await readUser(c.env, c.req.raw);
  if (!user || user.role !== "admin") return c.json({ error: "Forbidden" }, 403);
  return c.json({ ok: true, ...(await settleVirtualBets(c.env)) });
});
