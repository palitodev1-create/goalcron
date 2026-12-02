import { Hono } from "hono";
import type { Env, UserRow } from "./types";
import { ALLOWED_LEAGUES, LEAGUE_IDS, dayString, money, now, uid } from "./lib";
import { credit, debit, getSettings, getWallet, logTx, setSetting } from "./db";
import { verifyPassword } from "./lib";
import { activeWithdrawNetworks, getPaymentMethod, listPaymentMethods } from "./payments";
import { notifyAdmins, notifyUser } from "./notify";
import { sendEmail } from "./email";
import {
  apiFootball,
  getMatch,
  listByDate,
  listLive,
  listUpcoming,
  refreshDate,
  refreshFixture,
  refreshLive,
  refreshUpcoming,
} from "./football";
import { getBetsForUser, placeBet, settleBets, BetError } from "./bets";
import { virtualBetsForUser } from "./virtual";
import { getEspnMatches, getEspnLive, findEspnForTeams, mergeApiForBetting, type DisplayMatch } from "./espn";

export const wallet = new Hono<{ Bindings: Env }>();
export const matches = new Hono<{ Bindings: Env }>();
export const bets = new Hono<{ Bindings: Env }>();
export const support = new Hono<{ Bindings: Env }>();
export const push = new Hono<{ Bindings: Env }>();

export async function requireUser(c: any): Promise<UserRow | null> {
  const { readUser } = await import("./lib");
  const user = await readUser(c.env, c.req.raw);
  if (user) c.set("user", user);
  return user;
}

/* ------------------------------- WALLET ------------------------------- */

wallet.get("/summary", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const w = await getWallet(c.env, user.id);
  const s = await getSettings(c.env);
  const [depositMethods, withdrawMethods] = await Promise.all([
    listPaymentMethods(c.env, "deposit", true),
    listPaymentMethods(c.env, "withdraw", true),
  ]);
  return c.json({
    deposit_balance: w.deposit_balance,
    withdrawal_balance: w.withdrawal_balance,
    total: w.deposit_balance + w.withdrawal_balance,
    min_deposit: Number(s.min_deposit),
    min_withdrawal: Number(s.min_withdrawal),
    deposit_network: s.deposit_network,
    deposit_address: s.deposit_address,
    deposit_methods: depositMethods.map((m) => ({ id: m.id, name: m.name, network: m.network, address: m.address || "", details: m.details || "" })),
    withdraw_methods: withdrawMethods.map((m) => ({ id: m.id, name: m.name, network: m.network })),
    withdrawal_networks: withdrawMethods.map((m) => m.network),
    has_withdrawal_pin: !!(user as any).withdrawal_pin_hash,
    withdrawal_network: user.withdrawal_network,
    withdrawal_address: user.withdrawal_address,
  });
});

wallet.post("/deposit", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const b = await c.req.json().catch(() => ({}));
  const s = await getSettings(c.env);
  const amount = Math.round(Number(b.amount));
  const min = Number(s.min_deposit) || 1000;
  if (!isFinite(amount) || amount < min) return c.json({ error: `Minimum deposit is ${money(min)}.` }, 400);
  const txHash = String(b.tx_hash || "").trim();
  if (txHash.length < 8) return c.json({ error: "Enter the transaction hash / reference for your transfer." }, 400);

  let method = b.method_id ? await getPaymentMethod(c.env, String(b.method_id)) : null;
  if (method && (method.kind !== "deposit" || !method.active)) method = null;
  if (!method) {
    const methods = await listPaymentMethods(c.env, "deposit", true);
    method = methods.find((m) => (m.address || "").trim()) || null;
  }
  const address = (method?.address || s.deposit_address || "").trim();
  if (!address) {
    return c.json({ error: "No deposit address is configured yet. Please contact support or choose another payment method." }, 400);
  }
  const network = method?.network || String(b.network || s.deposit_network);
  const id = uid("dep_");
  await c.env.DB.prepare(
    "INSERT INTO deposits (id, user_id, amount, method, network, tx_hash, status, created_at) VALUES (?,?,?,?,?,?, 'PENDING', ?)",
  )
    .bind(id, user.id, amount, method?.name || "crypto", network, txHash, now())
    .run();
  await logTx(c.env, user.id, "DEPOSIT_REQUEST", amount, "deposit", "PENDING", id, "Awaiting admin confirmation");
  await notifyAdmins(c.env, `New deposit request: ${user.name} (${user.email}) for ${money(amount)}.`);
  await notifyUser(c.env, user.id, {
    title: "Deposit request received",
    body: `We received your deposit request for ${money(amount)}. It will be credited after confirmation.`,
    url: "/#/wallet",
    type: "wallet",
  });
  await sendEmail(
    c.env,
    user.email,
    "GoalCron deposit request received",
    `<p>Hi ${user.name},</p><p>Your deposit request of <b>${money(amount)}</b> has been received and is pending confirmation.</p>
     <p>Transaction reference: <code>${txHash}</code></p>`,
    { title: "Deposit request received" },
  );
  return c.json({ ok: true, id, message: "Deposit submitted. It will be credited after admin confirmation." });
});

wallet.get("/deposits", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const rows = await c.env.DB.prepare("SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC")
    .bind(user.id)
    .all<any>();
  return c.json({ deposits: rows.results || [] });
});

wallet.post("/withdraw", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const b = await c.req.json().catch(() => ({}));
  const s = await getSettings(c.env);
  const amount = Math.round(Number(b.amount));
  const min = Number(s.min_withdrawal) || 1000;
  if (!isFinite(amount) || amount < min) return c.json({ error: `Minimum withdrawal is ${money(min)}.` }, 400);
  if (!user.withdrawal_network || !user.withdrawal_address) {
    return c.json({ error: "Add your crypto withdrawal method in Profile before withdrawing." }, 400);
  }
  if (!(user as any).withdrawal_pin_hash) {
    return c.json({ error: "Set your withdrawal PIN in Profile before withdrawing." }, 400);
  }
  if (!(await verifyPassword(String(b.pin || ""), (user as any).withdrawal_pin_hash))) {
    return c.json({ error: "Incorrect withdrawal PIN." }, 400);
  }
  const networks = await activeWithdrawNetworks(c.env);
  if (networks.length && !networks.includes(user.withdrawal_network || "")) {
    return c.json({ error: "Your saved withdrawal network is no longer available. Update it in Profile." }, 400);
  }
  const w = await getWallet(c.env, user.id);
  if (amount > w.withdrawal_balance) {
    return c.json(
      {
        error: `Withdrawal balance is ${money(w.withdrawal_balance)}. You can only withdraw winnings from your withdrawal balance — deposit balance cannot be withdrawn.`,
      },
      400,
    );
  }
  const ok = await debit(c.env, user.id, "withdrawal", amount);
  if (!ok) return c.json({ error: "Insufficient withdrawal balance." }, 400);
  const id = uid("wd_");
  await c.env.DB.prepare(
    "INSERT INTO withdrawals (id, user_id, amount, network, address, status, created_at) VALUES (?,?,?,?,?, 'PENDING', ?)",
  )
    .bind(id, user.id, amount, user.withdrawal_network, user.withdrawal_address, now())
    .run();
  await logTx(c.env, user.id, "WITHDRAWAL_REQUEST", -amount, "withdrawal", "PENDING", id, user.withdrawal_address);
  await notifyAdmins(c.env, `New withdrawal request: ${user.name} (${user.email}) for ${money(amount)} ${user.withdrawal_network}.`);
  await notifyUser(c.env, user.id, {
    title: "Withdrawal requested",
    body: `${money(amount)} is on hold and pending admin approval. You will be notified once it is processed.`,
    url: "/#/wallet",
    type: "wallet",
  });
  return c.json({ ok: true, id, message: "Withdrawal submitted for approval." });
});

wallet.get("/withdrawals", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const rows = await c.env.DB.prepare("SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC")
    .bind(user.id)
    .all<any>();
  return c.json({ withdrawals: rows.results || [] });
});

wallet.get("/transactions", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const rows = await c.env.DB.prepare(
    `SELECT t.*, d.status as deposit_status, w.status as withdrawal_status
     FROM transactions t
     LEFT JOIN deposits d ON t.reference = d.id
     LEFT JOIN withdrawals w ON t.reference = w.id
     WHERE t.user_id = ? ORDER BY t.created_at DESC LIMIT 200`,
  )
    .bind(user.id)
    .all<any>();
  return c.json({ transactions: rows.results || [] });
});

/* ------------------------------- PLANS + MATCHES ------------------------------- */

export const publicApi = new Hono<{ Bindings: Env }>();

publicApi.get("/plans", async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM plans WHERE active = 1 ORDER BY sort_order ASC, rate_percent DESC")
    .all<any>();
  return c.json({
    plans: (rows.results || []).map((p) => ({
      id: p.id,
      name: p.name,
      rate_percent: p.rate_percent,
      min_matches: p.min_matches,
      max_matches: p.max_matches,
      description: p.description,
      active: !!p.active,
    })),
    leagues: ALLOWED_LEAGUES,
  });
});

function filterMatches(list: any[], opts: { category?: string; league?: number; search?: string; status?: string }) {
  let out = list;
  if (opts.league) out = out.filter((m) => m.league_id === Number(opts.league));
  if (opts.search) {
    const q = opts.search.toLowerCase();
    out = out.filter(
      (m) => m.home.name.toLowerCase().includes(q) || m.away.name.toLowerCase().includes(q) || m.league.toLowerCase().includes(q),
    );
  }
  if (opts.status === "live") out = out.filter((m) => m.live);
  if (opts.status === "upcoming") out = out.filter((m) => m.status === "NS");
  if (opts.status === "finished") out = out.filter((m) => m.finished);
  if (opts.category && opts.category !== "all") {
    const map: Record<string, (m: any) => boolean> = {
      clubs: (m) => m.league_id !== 1,
      world: (m) => m.league_id === 1,
      brazilian: (m) => m.league_id === 71,
      european: (m) => [140, 135, 78, 61, 2, 3].includes(m.league_id),
      premier: (m) => m.league_id === 39,
      international: (m) => [1, 2, 3].includes(m.league_id),
      other: (m) => ![39, 140, 135, 78, 61, 71, 1, 2, 3].includes(m.league_id),
    };
    if (map[opts.category]) out = out.filter(map[opts.category]);
  }
  return out;
}

export async function apiWindow(env: Env) {
  const rows = await env.DB.prepare(
    `SELECT * FROM matches_cache WHERE league_id IN (${LEAGUE_IDS.join(",")})
     AND kickoff BETWEEN ? AND ? ORDER BY kickoff ASC`,
  )
    .bind(now() - 2 * 86400, now() + 10 * 86400)
    .all<any>();
  return rows.results || [];
}

function apiRowToDisplay(row: any): DisplayMatch {
  const league = ALLOWED_LEAGUES.find((l) => l.id === row.league_id);
  const short = row.status_short;
  return {
    id: Number(row.fixture_id),
    source: "api",
    league_id: row.league_id,
    league: row.league_name,
    country: row.country || league?.country || "",
    category: league?.category || "clubs",
    home: { name: row.home_name, logo: row.home_logo || "" },
    away: { name: row.away_name, logo: row.away_logo || "" },
    kickoff: Number(row.kickoff),
    status: short,
    status_long: row.status_long || short,
    minute: row.minute ?? null,
    home_goals: row.home_goals ?? null,
    away_goals: row.away_goals ?? null,
    venue: row.venue || "",
    city: row.city || "",
    live: ["1H", "2H", "HT", "ET", "P", "LIVE"].includes(short),
    finished: ["FT", "AET", "PEN"].includes(short),
    cancelled: ["PST", "CANC", "ABD", "SUSP"].includes(short),
    betting: short === "NS" && Number(row.kickoff) > now() - 300,
    bet_fixture_id: Number(row.fixture_id),
  };
}

/**
 * Match list: ESPN free display layer first. API-Football is only used to
 * attach real fixture IDs (for betting/settlement) and as a failure fallback.
 */
export async function matchesPayload(env: Env, url: URL) {
  const date = url.searchParams.get("date");
  const liveOnly = url.searchParams.get("live") === "1";
  let source: "espn" | "api" = "espn";
  let stale = false;
  let message: string | null = null;
  let base: DisplayMatch[] = [];
  let lastUpdated = now();

  const espn = await getEspnMatches(env, date || (liveOnly ? dayString(0) : 7));
  const rows = await apiWindow(env).catch(() => []);
  let merged: DisplayMatch[] = [];

  if (espn.ok) {
    merged = mergeApiForBetting(espn.matches, rows);
    if (!merged.length && rows.length) {
      merged = rows.map(apiRowToDisplay);
      source = "api";
    }
  } else {
    source = "api";
    let fallback;
    if (liveOnly) fallback = await refreshLive(env);
    else if (date) {
      const ttl = Number(await (await import("./db")).getSetting(env, "fixtures_cache_seconds")) || 21600;
      fallback = await refreshDate(env, date, ttl);
    } else {
      await refreshUpcoming(env, 3);
    }
    stale = fallback?.stale || true;
    const freshRows = await apiWindow(env);
    merged = freshRows.map(apiRowToDisplay);
    const cached = await env.DB.prepare("SELECT fetched_at FROM api_cache WHERE cache_key = 'live:all'").first<any>();
    lastUpdated = cached?.fetched_at || 0;
    message = `Showing cached matches — live update paused. Last updated: ${
      lastUpdated ? new Date(lastUpdated * 1000).toLocaleString("en-GB", { timeZone: "Africa/Lagos" }) : "unknown"
    }`;
  }

  if (liveOnly) merged = merged.filter((m) => m.live);
  if (date) {
    const start = Math.floor(new Date(date + "T00:00:00Z").getTime() / 1000);
    merged = merged.filter((m) => m.kickoff >= start && m.kickoff < start + 86400);
  }

  const filtered = filterMatches(merged, {
    category: url.searchParams.get("category") || undefined,
    league: url.searchParams.get("league") ? Number(url.searchParams.get("league")) : undefined,
    search: url.searchParams.get("search") || undefined,
    status: url.searchParams.get("status") || undefined,
  });
  const seen = new Set<number>();
  const unique = filtered.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  unique.sort((a, b) => {
    if (a.live !== b.live) return a.live ? -1 : 1;
    return a.kickoff - b.kickoff;
  });

  return {
    matches: unique,
    total: unique.length,
    leagues_count: new Set(unique.map((m) => m.league_id)).size,
    source,
    stale,
    last_updated: lastUpdated,
    betting_available: unique.filter((m) => m.betting).length,
    message: message || (source === "espn" && espn.failures > 0 ? "Some leagues are temporarily unavailable — showing the rest of today's fixtures." : null),
  };
}

publicApi.get("/matches", async (c) => c.json(await matchesPayload(c.env, new URL(c.req.url))));

publicApi.get("/matches/live", async (c) => {
  const betId = c.req.query("bet_id");
  const rows = await apiWindow(c.env).catch(() => []);
  if (betId) {
    const user = await requireUser(c);
    if (!user) return c.json({ error: "Unauthorized" }, 401);
    const bet = await c.env.DB.prepare("SELECT * FROM bets WHERE id = ? AND user_id = ?")
      .bind(betId, user.id)
      .first<any>();
    if (!bet) return c.json({ error: "Bet not found" }, 404);
    const sels = await c.env.DB.prepare("SELECT * FROM bet_selections WHERE bet_id = ?")
      .bind(betId)
      .all<any>();
    const espnToday = await getEspnMatches(c.env, dayString(0)).catch(() => ({ ok: false } as any));
    const out: any[] = [];
    for (const s of sels.results || []) {
      const espn = await findEspnForTeams(c.env, s.home_name, s.away_name, Number(s.kickoff || 0)).catch(() => null);
      const apiRow = rows.find((r) => Number(r.fixture_id) === Number(s.fixture_id));
      const fallback = apiRow ? apiRowToDisplay(apiRow) : await getMatch(c.env, Number(s.fixture_id));
      const m = espn
        ? { ...espn, bet_fixture_id: Number(s.fixture_id), betting: true, prediction: s.prediction }
        : fallback
          ? { ...(fallback as any), betting: true, bet_fixture_id: Number(s.fixture_id), prediction: s.prediction }
          : null;
      if (m) out.push(m);
    }
    if (!out.length && (espnToday as any).ok === false) {
      await refreshLive(c.env).catch(() => {});
      for (const s of sels.results || []) {
        const m = await getMatch(c.env, Number(s.fixture_id));
        if (m) out.push({ ...m, betting: true, bet_fixture_id: Number(s.fixture_id), prediction: s.prediction });
      }
    }
    return c.json({ matches: out, bet_id: betId });
  }

  const espn = await getEspnLive(c.env);
  if (espn.ok) {
    const merged = mergeApiForBetting(espn.matches, rows).filter((m) => m.live);
    return c.json({
      matches: merged,
      stale: false,
      last_updated: now(),
      source: "espn",
      message: null,
    });
  }
  const r = await refreshLive(c.env);
  return c.json({
    matches: (await listLive(c.env)).map((m: any) => ({ ...m, source: "api", bet_fixture_id: m.id, betting: true })),
    stale: r.stale,
    last_updated: r.fetchedAt,
    source: "api",
    message: r.stale ? "Showing cached live matches — live update paused." : null,
  });
});

publicApi.get("/matches/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid match id" }, 400);

  const cached = await getMatch(c.env, id);
  if (cached) {
    return c.json({ match: { ...cached, source: "api", betting: cached.status === "NS", bet_fixture_id: id } });
  }

  // ESPN ids are large; look in the free display cache before touching API quota.
  const espn = await getEspnMatches(c.env, 7);
  const found = espn.matches.find((m) => Number(m.id) === id || Number(m.espn_id) === id);
  if (found) {
    const rows = await apiWindow(c.env);
    const merged = mergeApiForBetting([found], rows);
    return c.json({ match: merged[0], source: "espn" });
  }

  if (id < 1_000_000_000) await refreshFixture(c.env, id);
  const m = await getMatch(c.env, id);
  if (!m) return c.json({ error: "Match not found" }, 404);
  return c.json({ match: { ...m, source: "api", bet_fixture_id: id, betting: false } });
});

publicApi.get("/leagues", async (c) => c.json({ leagues: ALLOWED_LEAGUES }));

publicApi.get("/standings/:leagueId", async (c) => {
  const id = Number(c.req.param("leagueId"));
  const settings = await getSettings(c.env);
  let season = Number(settings.current_season) || 2025;
  let r = await apiFootball(c.env, `/standings?league=${id}&season=${season}`, {
    cacheKey: `standings:${id}:${season}`,
    ttl: 3600,
  });
  if (r.planRestricted) {
    season = Number(settings.fallback_season) || 2024;
    r = await apiFootball(c.env, `/standings?league=${id}&season=${season}`, {
      cacheKey: `standings:${id}:${season}`,
      ttl: 3600,
    });
  }
  return c.json({ standings: r.data?.response?.[0]?.league?.standings?.[0] || [], season, stale: r.stale });
});

publicApi.get("/search", async (c) => {
  const q = String(c.req.query("q") || "").trim();
  if (q.length < 2) return c.json({ error: "Enter at least 2 characters" }, 400);
  const [teams, leagues] = await Promise.all([
    apiFootball(c.env, `/teams?search=${encodeURIComponent(q)}`, { cacheKey: `search:teams:${q.toLowerCase()}`, ttl: 86400 }),
    apiFootball(c.env, `/leagues?search=${encodeURIComponent(q)}`, { cacheKey: `search:leagues:${q.toLowerCase()}`, ttl: 86400 }),
  ]);
  return c.json({
    teams: (teams.data?.response || []).slice(0, 20),
    leagues: (leagues.data?.response || []).slice(0, 20),
    stale: teams.stale || leagues.stale,
  });
});

/* ------------------------------- BETS ------------------------------- */

bets.post("/place", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const b = await c.req.json().catch(() => ({}));
  try {
    const result = await placeBet(c.env, user, {
      plan_id: String(b.plan_id || ""),
      selections: Array.isArray(b.selections) ? b.selections : [],
      capital: Number(b.capital),
      pay_from: b.pay_from === "withdrawal" ? "withdrawal" : "deposit",
    });
    return c.json({ ok: true, bet: result, message: "Bet placed successfully." });
  } catch (e: any) {
    if (e instanceof BetError) return c.json({ error: e.message }, e.status as any);
    return c.json({ error: String(e?.message || "Could not place bet") }, 400);
  }
});

bets.get("/my", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const status = c.req.query("status") || "ALL";
  const [real, virtual] = await Promise.all([
    getBetsForUser(c.env, user.id, status),
    virtualBetsForUser(c.env, user.id, status),
  ]);
  const list = [...real, ...virtual].sort((a: any, b: any) => b.created_at - a.created_at);
  return c.json({
    bets: list,
    counts: {
      active: list.filter((b: any) => b.status === "ACTIVE").length,
      won: list.filter((b: any) => b.status === "WON").length,
      lost: list.filter((b: any) => b.status === "LOST").length,
      refunded: list.filter((b: any) => b.status === "REFUNDED").length,
      virtual: virtual.length,
    },
  });
});

bets.get("/:id", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const list = [...(await getBetsForUser(c.env, user.id)), ...(await virtualBetsForUser(c.env, user.id))];
  const bet = list.find((b: any) => b.id === c.req.param("id"));
  if (!bet) return c.json({ error: "Bet not found" }, 404);
  return c.json({ bet });
});

bets.post("/settle", async (c) => {
  const user = await requireUser(c);
  if (!user || user.role !== "admin") return c.json({ error: "Forbidden" }, 403);
  const r = await settleBets(c.env);
  return c.json({ ok: true, ...r });
});

/* ------------------------------- SUPPORT ------------------------------- */

support.get("/messages", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  let ticket = await c.env.DB.prepare("SELECT * FROM support_tickets WHERE user_id = ?").bind(user.id).first<any>();
  if (!ticket) {
    const id = uid("tk_");
    await c.env.DB.prepare(
      "INSERT INTO support_tickets (id, user_id, status, last_message_at, created_at) VALUES (?,?, 'open', ?, ?)",
    )
      .bind(id, user.id, now(), now())
      .run();
    ticket = { id, user_id: user.id, status: "open", unread_admin_count: 0, unread_user_count: 0 };
  }
  const rows = await c.env.DB.prepare(
    "SELECT * FROM support_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 300",
  )
    .bind(user.id)
    .all<any>();
  const s = await getSettings(c.env);
  const typingAt = Number((await c.env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(`typing:${user.id}`).first<any>())?.value || 0);
  return c.json({
    messages: rows.results || [],
    ticket,
    admin_online: s.support_online === "1",
    admin_typing: typingAt > 0 && now() - typingAt < 6,
    offline_note: s.support_offline_note,
  });
});

support.post("/messages", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const b = await c.req.json().catch(() => ({}));
  const message = String(b.message || "").trim().slice(0, 4000);
  const image = typeof b.image_url === "string" ? b.image_url : "";
  if (!message && !image) return c.json({ error: "Write a message first." }, 400);
  if (image && (!image.startsWith("data:image/") || image.length > 500000)) {
    return c.json({ error: "Image too large. Use an image under 350KB." }, 400);
  }
  const id = uid("msg_");
  await c.env.DB.prepare(
    "INSERT INTO support_messages (id, user_id, sender_type, message, image_url, created_at) VALUES (?,?, 'user', ?, ?, ?)",
  )
    .bind(id, user.id, message, image || null, now())
    .run();
  await c.env.DB.prepare(
    `INSERT INTO support_tickets (id, user_id, status, last_message_at, unread_admin_count, created_at)
     VALUES (?,?, 'open', ?, 1, ?)
     ON CONFLICT(user_id) DO UPDATE SET status='open', last_message_at=excluded.last_message_at,
       unread_admin_count = unread_admin_count + 1`,
  )
    .bind(uid("tk_"), user.id, now(), now())
    .run();
  await notifyAdmins(c.env, `New support message from ${user.name}: ${(message || "Image attachment").slice(0, 140)}`);
  return c.json({ ok: true, id });
});

support.post("/read", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE support_messages SET is_read = 1 WHERE user_id = ? AND sender_type = 'admin'").bind(user.id),
    c.env.DB.prepare("UPDATE support_tickets SET unread_user_count = 0 WHERE user_id = ?").bind(user.id),
  ]);
  return c.json({ ok: true });
});

/* ------------------------------- PUSH ------------------------------- */

push.get("/public-key", async (c) =>
  c.json({ publicKey: c.env.VAPID_PUBLIC_KEY || "", enabled: !!c.env.VAPID_PUBLIC_KEY }),
);

push.post("/subscribe", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const b = await c.req.json().catch(() => ({}));
  const sub = b.subscription || b;
  const endpoint = String(sub?.endpoint || "");
  const p256dh = String(sub?.keys?.p256dh || "");
  const authKey = String(sub?.keys?.auth || "");
  if (!endpoint.startsWith("https://") || !p256dh || !authKey) {
    return c.json({ error: "Invalid push subscription." }, 400);
  }
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  )
    .bind(uid("ps_"), user.id, endpoint, p256dh, authKey, c.req.header("user-agent") || "", now())
    .run();
  await c.env.DB.prepare("UPDATE users SET push_token = ? WHERE id = ?").bind(endpoint.slice(0, 400), user.id).run();
  return c.json({ ok: true });
});

push.post("/unsubscribe", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const b = await c.req.json().catch(() => ({}));
  if (b.endpoint) {
    await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?")
      .bind(String(b.endpoint), user.id)
      .run();
  }
  return c.json({ ok: true });
});

push.post("/test", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  const { sendPushToUser } = await import("./push");
  const sent = await sendPushToUser(c.env, user.id, {
    title: "GoalCron",
    body: "Push notifications are working 🎉",
    url: "/#/home",
  });
  return c.json({ ok: true, sent });
});
