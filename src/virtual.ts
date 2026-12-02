import type { Env, UserRow } from "./types";
import { LEAGUE_IDS, money, now, uid } from "./lib";
import { credit, debit, getSetting, logTx } from "./db";
import { notifyUser } from "./notify";

export const VIRTUAL_LEAGUES = [
  { id: "vpl", name: "Virtual Premier League", slug: "vpl", team_count: 80, sort_order: 1 },
  { id: "vll", name: "Virtual La Liga", slug: "vll", team_count: 70, sort_order: 2 },
  { id: "vcc", name: "Virtual Champions Cup", slug: "vcc", team_count: 100, sort_order: 3 },
  { id: "vwc", name: "Virtual World Cup", slug: "vwc", team_count: 60, sort_order: 4 },
];

const CITIES = [
  "London","Manchester","Liverpool","Madrid","Barcelona","Munich","Paris","Milan","Rome","Lisbon",
  "Porto","Amsterdam","Berlin","Dortmund","Naples","Turin","Seville","Valencia","Rio","Sao Paulo",
  "Buenos Aires","Lagos","Abuja","Cairo","Casablanca","Accra","Nairobi","Johannesburg","Tokyo","Seoul",
  "Beijing","Sydney","New York","Los Angeles","Miami","Toronto","Mexico City","Bogota","Lima","Santiago",
  "Montevideo","Athens","Istanbul","Moscow","Kyiv","Warsaw","Prague","Vienna","Zurich","Brussels",
  "Copenhagen","Stockholm","Oslo","Helsinki","Dublin","Glasgow","Edinburgh","Birmingham","Leeds","Newcastle",
  "Southampton","Brighton","Nottingham","Leicester","Everton","Fulham","Brentford","Wolves","Aston","Chelsea",
  "Arsenal","Tottenham","West Ham","Crystal","Hull","Sunderland","Burnley","Sheffield","Norwich","Watford",
  "Bournemouth","Luton","Coventry","Ipswich","Derby","Stoke","Swansea","Cardiff","Middlesbrough","West Brom",
  "Reading","Oxford","Cambridge","York","Bath","Exeter","Perth","Adelaide","Auckland","Wellington",
];
const SUFFIXES = [
  "United","City","FC","Athletic","Rovers","Wanderers","Rangers","Kings","Eagles","Lions",
  "Stars","Royals","Tigers","Dragons","Falcons","Warriors","Panthers","Knights","Hawks","Sharks",
  "Wolves","Comets","Titans","Giants","Mavericks","Pioneers","Dynamos","Storm","Thunder","Vipers",
  "Cobras","Bulldogs",
];
const COLORS = ["#12d97c","#0aab5f","#1fa76b","#57e39b","#0e8f57","#1c6b48","#3adf93","#0b7a4b","#86f7c5","#125c3c"];

function hashNum(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function initials(name: string): string {
  const parts = name.replace(/^Virtual\s+/i, "").split(/\s+/).filter(Boolean);
  const base = parts.map((p) => p[0]).join("").toUpperCase();
  return (base || "VC").slice(0, 3);
}

function poisson(lambda: number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L && k < 8);
  return Math.max(0, Math.min(6, k - 1));
}

function finalScore(homeAttack: number, homeDefense: number, awayAttack: number, awayDefense: number) {
  const homeExp = Math.max(0.25, 1.15 + (homeAttack - awayDefense) / 32 + 0.22);
  const awayExp = Math.max(0.18, 1.0 + (awayAttack - homeDefense) / 36);
  return { hg: poisson(homeExp), ag: poisson(awayExp) };
}

function goalTimeline(hg: number, ag: number): string {
  const goals: { m: number; s: "H" | "A" }[] = [];
  for (let i = 0; i < hg; i++) goals.push({ m: 1 + Math.floor(Math.random() * 90), s: "H" });
  for (let i = 0; i < ag; i++) goals.push({ m: 1 + Math.floor(Math.random() * 90), s: "A" });
  goals.sort((a, b) => a.m - b.m);
  return JSON.stringify(goals);
}

export async function ensureVirtualSeed(env: Env): Promise<void> {
  const count = await env.DB.prepare("SELECT COUNT(*) as c FROM virtual_teams").first<{ c: number }>();
  if ((count?.c || 0) >= 310) return;

  for (const lg of VIRTUAL_LEAGUES) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO virtual_leagues (id,name,slug,team_count,sort_order,active) VALUES (?,?,?,?,?,1)",
    ).bind(lg.id, lg.name, lg.slug, lg.team_count, lg.sort_order).run();
  }

  const existing = await env.DB.prepare("SELECT COUNT(*) as c FROM virtual_teams").first<{ c: number }>();
  if ((existing?.c || 0) >= 310) return;

  const used = new Set<string>();
  const usedShort = new Map<string, Set<string>>();
  const batch: D1PreparedStatement[] = [];
  const insert = env.DB.prepare(
    `INSERT OR IGNORE INTO virtual_teams
     (id,league_id,name,short_name,color,attack,defense,form,last_played_round,played,wins,draws,losses,goals_for,goals_against,points,active)
     VALUES (?,?,?,?,?,?,?,?,0,0,0,0,0,0,0,0,1)`,
  );

  for (const lg of VIRTUAL_LEAGUES) {
    const leagueUsedShort = usedShort.get(lg.id) || new Set<string>();
    usedShort.set(lg.id, leagueUsedShort);
    let made = 0;
    let ci = 0;
    while (made < lg.team_count && ci < 4000) {
      const city = CITIES[(ci + lg.sort_order * 13) % CITIES.length];
      const suffix = SUFFIXES[(ci * 7 + lg.sort_order * 5) % SUFFIXES.length];
      const name = `Virtual ${city} ${suffix}`;
      ci++;
      if (used.has(name)) continue;
      used.add(name);
      let short = initials(name);
      let n = 1;
      while (leagueUsedShort.has(short)) short = initials(name).slice(0, 2) + String(n++);
      leagueUsedShort.add(short);
      const seed = hashNum(lg.id + name);
      const attack = 60 + (seed % 36);
      const defense = 60 + ((seed >> 5) % 36);
      const forms = ["WWDLW","WDWWL","LWWDD","DWLWW","WLWDW","DDWLL","WWWDL","LDLWW"];
      const form = forms[seed % forms.length];
      const id = `vt_${lg.slug}_${made + 1}`;
      batch.push(insert.bind(id, lg.id, name, short, COLORS[seed % COLORS.length], attack, defense, form));
      made++;
      if (batch.length >= 60) {
        await env.DB.batch(batch);
        batch.length = 0;
      }
    }
  }
  if (batch.length) await env.DB.batch(batch);
}

async function createRound(env: Env, leagueId: string, kickoff: number): Promise<void> {
  const existing = await env.DB.prepare("SELECT id FROM virtual_rounds WHERE league_id = ? AND kickoff = ?")
    .bind(leagueId, kickoff)
    .first<any>();
  if (existing) return;
  const max = await env.DB.prepare("SELECT COALESCE(MAX(round_no),0) as r FROM virtual_rounds WHERE league_id = ?")
    .bind(leagueId)
    .first<{ r: number }>();
  const roundNo = (max?.r || 0) + 1;
  const roundId = `vr_${leagueId}_${roundNo}`;
  try {
    await env.DB.prepare(
      "INSERT INTO virtual_rounds (id,league_id,round_no,kickoff,status,created_at) VALUES (?,?,?,?, 'SCHEDULED', ?)",
    ).bind(roundId, leagueId, roundNo, kickoff, now()).run();
  } catch {
    return;
  }

  const teams = await env.DB.prepare(
    "SELECT * FROM virtual_teams WHERE league_id = ? AND active = 1 ORDER BY last_played_round ASC, played ASC, RANDOM() LIMIT 40",
  ).bind(leagueId).all<any>();
  const list = teams.results || [];
  if (list.length < 20) return;
  const pool = [...list];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const batch: D1PreparedStatement[] = [];
  for (let i = 0; i < 20; i++) {
    const home = pool[i * 2];
    const away = pool[i * 2 + 1];
    const { hg, ag } = finalScore(home.attack, home.defense, away.attack, away.defense);
    batch.push(
      env.DB.prepare(
        `INSERT INTO virtual_matches
         (id,league_id,round_no,home_team_id,away_team_id,home_name,away_name,home_short,away_short,
          home_color,away_color,kickoff,status,minute,home_goals,away_goals,final_home,final_away,goals_json,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'NS',0,0,0,?,?,?,?)`,
      ).bind(
        `${roundId}_m${i + 1}`,
        leagueId,
        roundNo,
        home.id,
        away.id,
        home.name,
        away.name,
        home.short_name,
        away.short_name,
        home.color,
        away.color,
        kickoff,
        hg,
        ag,
        goalTimeline(hg, ag),
        now(),
      ),
    );
    batch.push(
      env.DB.prepare("UPDATE virtual_teams SET last_played_round = ?, played = played + 1 WHERE id IN (?,?)")
        .bind(roundNo, home.id, away.id),
    );
  }
  await env.DB.batch(batch);
}

async function applyTeamStats(env: Env, match: any) {
  const hg = Number(match.final_home);
  const ag = Number(match.final_away);
  const homePts = hg > ag ? 3 : hg === ag ? 1 : 0;
  const awayPts = ag > hg ? 3 : hg === ag ? 1 : 0;
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE virtual_teams SET wins = wins + ?, draws = draws + ?, losses = losses + ?,
        goals_for = goals_for + ?, goals_against = goals_against + ?, points = points + ? WHERE id = ?`,
    ).bind(hg > ag ? 1 : 0, hg === ag ? 1 : 0, hg < ag ? 1 : 0, hg, ag, homePts, match.home_team_id),
    env.DB.prepare(
      `UPDATE virtual_teams SET wins = wins + ?, draws = draws + ?, losses = losses + ?,
        goals_for = goals_for + ?, goals_against = goals_against + ?, points = points + ? WHERE id = ?`,
    ).bind(ag > hg ? 1 : 0, hg === ag ? 1 : 0, ag < hg ? 1 : 0, ag, hg, awayPts, match.away_team_id),
  ]);
}

/** Create the live/current round and the next betting round, then simulate. */
export async function ensureVirtualRounds(env: Env, force = false): Promise<void> {
  const ts = now();
  if (!force) {
    try {
      const row = await env.DB.prepare("SELECT value FROM settings WHERE key='virtual_last_tick'").first<any>();
      if (row?.value && ts - Number(row.value) < 15) return;
      await env.DB.prepare("INSERT INTO settings (key,value) VALUES ('virtual_last_tick',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .bind(String(ts)).run();
    } catch {}
  }
  await ensureVirtualSeed(env);
  const slot = Math.floor(now() / 180) * 180;
  for (const lg of VIRTUAL_LEAGUES) {
    await createRound(env, lg.id, slot);
    await createRound(env, lg.id, slot + 180);
  }

  const matches = await env.DB.prepare(
    "SELECT * FROM virtual_matches WHERE kickoff <= ? AND kickoff >= ? AND status <> 'FT' ORDER BY kickoff ASC LIMIT 400",
  ).bind(now(), now() - 900).all<any>();

  for (const m of matches.results || []) {
    const elapsed = Math.max(0, now() - Number(m.kickoff));
    const minute = Math.min(90, Math.floor((elapsed / 180) * 90));
    let hg = 0;
    let ag = 0;
    try {
      const goals = JSON.parse(m.goals_json || "[]");
      for (const g of goals) {
        if (Number(g.m) <= minute) {
          if (g.s === "H") hg++;
          else ag++;
        }
      }
    } catch {
      hg = m.final_home;
      ag = m.final_away;
    }
    const status = minute >= 90 ? "FT" : minute < 45 ? "1H" : "2H";
    await env.DB.prepare(
      "UPDATE virtual_matches SET minute = ?, home_goals = ?, away_goals = ?, status = ? WHERE id = ? AND status <> 'FT'",
    ).bind(minute, hg, ag, status, m.id).run();

    if (status === "FT") {
      const upd = await env.DB.prepare("UPDATE virtual_matches SET stats_applied = 1 WHERE id = ? AND stats_applied = 0")
        .bind(m.id)
        .run();
      if ((upd.meta?.changes || 0) > 0) await applyTeamStats(env, m);
    }
  }
  await env.DB.prepare("UPDATE virtual_rounds SET status = CASE WHEN kickoff + 180 <= ? THEN 'FINISHED' ELSE 'LIVE' END WHERE status <> 'FINISHED'")
    .bind(now())
    .run();

  // Retention: keep two hours of virtual history, but never delete a match
  // referenced by an active virtual bet.
  try {
    const last = await env.DB.prepare("SELECT value FROM settings WHERE key='virtual_last_clean'").first<any>();
    if (!last?.value || now() - Number(last.value) > 600) {
      await env.DB.prepare("INSERT INTO settings (key,value) VALUES ('virtual_last_clean',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .bind(String(now())).run();
      await env.DB.prepare(
        `DELETE FROM virtual_matches WHERE kickoff < ? AND id NOT IN (
           SELECT s.match_id FROM virtual_bet_selections s JOIN virtual_bets b ON b.id=s.bet_id WHERE b.status='ACTIVE'
         )`,
      ).bind(now() - 7200).run();
      await env.DB.prepare("DELETE FROM virtual_rounds WHERE kickoff < ?").bind(now() - 7200).run();
    }
  } catch {}
}

export async function virtualLeagues(env: Env) {
  await ensureVirtualSeed(env);
  const rows = await env.DB.prepare(
    `SELECT l.*, (SELECT COUNT(*) FROM virtual_teams t WHERE t.league_id = l.id) as teams
     FROM virtual_leagues l WHERE l.active = 1 ORDER BY l.sort_order`,
  ).all<any>();
  return rows.results || [];
}

export async function virtualTeams(env: Env, league?: string) {
  await ensureVirtualSeed(env);
  const rows = league
    ? await env.DB.prepare("SELECT * FROM virtual_teams WHERE league_id = ? AND active = 1 ORDER BY name").bind(league).all<any>()
    : await env.DB.prepare("SELECT * FROM virtual_teams WHERE active = 1 ORDER BY league_id, name").all<any>();
  return rows.results || [];
}

export async function virtualMatches(
  env: Env,
  opts: { league?: string; team?: string; search?: string; sort?: string; page?: number; limit?: number },
) {
  await ensureVirtualRounds(env);
  const limit = Math.min(100, Math.max(5, Number(opts.limit) || 20));
  const page = Math.max(1, Number(opts.page) || 1);
  const where: string[] = ["m.kickoff >= ?"];
  const args: any[] = [now() - 1200];
  if (opts.league) {
    where.push("m.league_id = ?");
    args.push(opts.league);
  }
  if (opts.team) {
    where.push("(m.home_team_id = ? OR m.away_team_id = ?)");
    args.push(opts.team, opts.team);
  }
  if (opts.search) {
    where.push("(m.home_name LIKE ? OR m.away_name LIKE ?)");
    args.push(`%${opts.search}%`, `%${opts.search}%`);
  }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  const count = await env.DB.prepare(`SELECT COUNT(*) as c FROM virtual_matches m ${whereSql}`)
    .bind(...args)
    .first<{ c: number }>();
  const order =
    opts.sort === "live"
      ? "CASE WHEN m.status IN ('1H','2H','HT') THEN 0 WHEN m.status='NS' THEN 1 ELSE 2 END ASC, m.kickoff ASC"
      : "CASE WHEN m.status='NS' THEN 0 WHEN m.status IN ('1H','2H','HT') THEN 1 ELSE 2 END ASC, m.kickoff ASC, m.league_id ASC";
  const rows = await env.DB.prepare(
    `SELECT m.*, l.name as league_name FROM virtual_matches m JOIN virtual_leagues l ON l.id = m.league_id
     ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`,
  )
    .bind(...args, limit, (page - 1) * limit)
    .all<any>();

  const live = await env.DB.prepare("SELECT COUNT(*) as c FROM virtual_matches WHERE status IN ('1H','2H','HT')")
    .first<{ c: number }>();

  return {
    matches: (rows.results || []).map((m) => ({
      id: m.id,
      league_id: m.league_id,
      league: m.league_name,
      home: { name: m.home_name, short: m.home_short, color: m.home_color },
      away: { name: m.away_name, short: m.away_short, color: m.away_color },
      kickoff: m.kickoff,
      status: m.status,
      minute: m.minute,
      home_goals: m.home_goals,
      away_goals: m.away_goals,
      live: ["1H", "2H", "HT"].includes(m.status),
      finished: m.status === "FT",
      betting: m.status === "NS" || (["1H", "2H"].includes(m.status) && Number(m.minute) < 60),
      round_no: m.round_no,
    })),
    total: count?.c || 0,
    page,
    limit,
    has_more: page * limit < (count?.c || 0),
    live_count: live?.c || 0,
  };
}

export async function placeVirtualBet(
  env: Env,
  user: UserRow,
  input: { plan_id: string; selections: { match_id: string; prediction: "WIN" | "LOSS" }[]; capital: number; pay_from: "deposit" | "withdrawal" },
) {
  const plan = await env.DB.prepare("SELECT * FROM plans WHERE id = ? AND active = 1").bind(input.plan_id).first<any>();
  if (!plan) throw new Error("This plan is not available.");
  const n = input.selections?.length || 0;
  if (!n) throw new Error("Select at least one virtual match.");
  if (n < plan.min_matches) throw new Error(`This plan needs minimum ${plan.min_matches} matches. You have selected ${n}.`);
  if (n > plan.max_matches) throw new Error(`This plan allows maximum ${plan.max_matches} matches.`);
  const capital = Math.round(Number(input.capital));
  if (!isFinite(capital) || capital < 100) throw new Error("Minimum stake is $1.00.");
  const payFrom = input.pay_from === "withdrawal" ? "withdrawal" : "deposit";
  const wallet = await env.DB.prepare("SELECT * FROM wallets WHERE user_id = ?").bind(user.id).first<any>();
  const available = payFrom === "deposit" ? wallet?.deposit_balance || 0 : wallet?.withdrawal_balance || 0;
  if (capital > available) throw new Error(`Insufficient ${payFrom} balance. Available ${money(available)}.`);

  const ids = input.selections.map((s) => String(s.match_id));
  if (new Set(ids).size !== ids.length) throw new Error("Each virtual match can only be selected once.");
  const rows = await env.DB.prepare(
    `SELECT * FROM virtual_matches WHERE id IN (${ids.map(() => "?").join(",")})`,
  ).bind(...ids).all<any>();
  const map = new Map((rows.results || []).map((r) => [r.id, r]));
  if (map.size !== ids.length) throw new Error("One or more virtual matches are no longer available.");
  for (const s of input.selections) {
    const m: any = map.get(String(s.match_id));
    if (!m) throw new Error("Virtual match not found.");
    if (m.status === "FT" || m.status === "PST" || m.status === "CANC") throw new Error(`${m.home_name} v ${m.away_name} is closed.`);
    if (Number(m.minute) >= 60) throw new Error(`${m.home_name} v ${m.away_name} is too late for live betting.`);
    if (s.prediction !== "WIN" && s.prediction !== "LOSS") throw new Error("Invalid prediction.");
  }
  const ok = await debit(env, user.id, payFrom, capital);
  if (!ok) throw new Error("Could not deduct stake.");
  const betId = uid("vbet_");
  const expectedProfit = Math.round((capital * plan.rate_percent) / 100) * n;
  const expectedPayout = capital + expectedProfit;
  const statements = [
    env.DB.prepare(
      `INSERT INTO virtual_bets (id,user_id,plan_id,plan_name,rate_percent,capital,selections_count,
        expected_profit,expected_payout,pay_from,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?, 'ACTIVE', ?)`,
    ).bind(betId, user.id, plan.id, plan.name, plan.rate_percent, capital, n, expectedProfit, expectedPayout, payFrom, now()),
    ...input.selections.map((s) => {
      const m: any = map.get(String(s.match_id));
      return env.DB.prepare(
        `INSERT INTO virtual_bet_selections (id,bet_id,match_id,league_name,home_name,away_name,home_short,away_short,
          home_color,away_color,prediction,kickoff,status_short,home_goals,away_goals)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        uid("vsel_"),
        betId,
        s.match_id,
        m.league_id,
        m.home_name,
        m.away_name,
        m.home_short,
        m.away_short,
        m.home_color,
        m.away_color,
        s.prediction,
        m.kickoff,
        m.status,
        m.home_goals,
        m.away_goals,
      );
    }),
  ];
  await env.DB.batch(statements);
  await logTx(env, user.id, "VIRTUAL_BET", -capital, payFrom, "COMPLETED", betId, `${plan.name} · ${n} virtual matches`);
  await notifyUser(env, user.id, {
    title: "Virtual bet placed 🎮",
    body: `${plan.name} · ${n} matches · Stake ${money(capital)} · Potential payout ${money(expectedPayout)}.`,
    url: "/#/virtual",
    type: "bet",
  });
  return { id: betId, plan_name: plan.name, capital, selections_count: n, expected_profit: expectedProfit, expected_payout: expectedPayout, status: "ACTIVE" };
}

function judge(hg: number, ag: number, prediction: string): boolean {
  if (hg === ag) return false;
  return prediction === "WIN" ? hg > ag : hg < ag;
}

export async function settleVirtualBets(env: Env, betId?: string): Promise<{ settled: number; checked: number }> {
  await ensureVirtualRounds(env);
  const bets = betId
    ? await env.DB.prepare("SELECT * FROM virtual_bets WHERE id = ? AND status = 'ACTIVE'").bind(betId).all<any>()
    : await env.DB.prepare("SELECT * FROM virtual_bets WHERE status = 'ACTIVE' ORDER BY created_at LIMIT 200").all<any>();
  let settled = 0;
  let checked = 0;
  for (const bet of bets.results || []) {
    checked++;
    const sels = await env.DB.prepare("SELECT * FROM virtual_bet_selections WHERE bet_id = ?").bind(bet.id).all<any>();
    const list = sels.results || [];
    if (!list.length) continue;
    const ids = list.map((s) => s.match_id);
    const rows = await env.DB.prepare(
      `SELECT * FROM virtual_matches WHERE id IN (${ids.map(() => "?").join(",")})`,
    ).bind(...ids).all<any>();
    const map = new Map((rows.results || []).map((r) => [r.id, r]));
    let pending = false;
    let wrong = false;
    const updates: D1PreparedStatement[] = [];
    for (const s of list) {
      const m: any = map.get(s.match_id);
      if (!m || m.status !== "FT") {
        pending = true;
        continue;
      }
      const outcome = judge(Number(m.final_home), Number(m.final_away), s.prediction) ? "CORRECT" : "WRONG";
      if (outcome === "WRONG") wrong = true;
      updates.push(
        env.DB.prepare(
          "UPDATE virtual_bet_selections SET status_short='FT', home_goals=?, away_goals=?, outcome=? WHERE id=?",
        ).bind(m.final_home, m.final_away, outcome, s.id),
      );
    }
    if (updates.length) await env.DB.batch(updates);
    if (pending) continue;

    if (wrong) {
      await env.DB.prepare("UPDATE virtual_bets SET status='LOST', payout=0, paid_profit=0, settled_at=? WHERE id=? AND status='ACTIVE'")
        .bind(now(), bet.id)
        .run();
      await logTx(env, bet.user_id, "VIRTUAL_LOST", 0, bet.pay_from, "LOST", bet.id, bet.plan_name);
      await notifyUser(env, bet.user_id, {
        title: "Virtual bet lost ❌",
        body: `${bet.plan_name} · ${bet.selections_count} virtual matches. Stake ${money(bet.capital)} was not returned.`,
        url: "/#/virtual",
        type: "bet",
      });
      settled++;
      continue;
    }

    const valid = list.length;
    const profit = Math.round((bet.capital * bet.rate_percent) / 100) * valid;
    const payout = bet.capital + profit;
    const upd = await env.DB.prepare(
      "UPDATE virtual_bets SET status='WON', payout=?, paid_profit=?, settled_at=?, result_note=? WHERE id=? AND status='ACTIVE'",
    ).bind(payout, profit, now(), `${valid}/${bet.selections_count} correct`, bet.id).run();
    if ((upd.meta?.changes || 0) === 0) continue;
    await credit(env, bet.user_id, "withdrawal", payout);
    await logTx(env, bet.user_id, "VIRTUAL_WON", payout, "withdrawal", "COMPLETED", bet.id, `Profit ${money(profit)}`);
    await notifyUser(env, bet.user_id, {
      title: "Virtual bet won 🎉",
      body: `${bet.plan_name} WON! Profit ${money(profit)} · Payout ${money(payout)} credited to your withdrawal balance.`,
      url: "/#/virtual",
      type: "bet",
    });
    settled++;
  }
  return { settled, checked };
}

export async function virtualBetsForUser(env: Env, userId: string, status?: string) {
  const rows = status && status !== "ALL"
    ? await env.DB.prepare("SELECT * FROM virtual_bets WHERE user_id = ? AND status = ? ORDER BY created_at DESC").bind(userId, status).all<any>()
    : await env.DB.prepare("SELECT * FROM virtual_bets WHERE user_id = ? ORDER BY created_at DESC").bind(userId).all<any>();
  const bets = rows.results || [];
  if (!bets.length) return [];
  const ids = bets.map((b) => b.id);
  const sels = await env.DB.prepare(
    `SELECT * FROM virtual_bet_selections WHERE bet_id IN (${ids.map(() => "?").join(",")}) ORDER BY kickoff`,
  ).bind(...ids).all<any>();
  const byBet = new Map<string, any[]>();
  for (const s of sels.results || []) {
    if (!byBet.has(s.bet_id)) byBet.set(s.bet_id, []);
    byBet.get(s.bet_id)!.push({
      id: s.id,
      fixture_id: s.match_id,
      league: s.league_name,
      home: s.home_name,
      away: s.away_name,
      home_short: s.home_short,
      away_short: s.away_short,
      home_color: s.home_color,
      away_color: s.away_color,
      prediction: s.prediction,
      kickoff: s.kickoff,
      status: s.status_short,
      home_goals: s.home_goals,
      away_goals: s.away_goals,
      outcome: s.outcome,
      live: ["1H", "2H", "HT"].includes(s.status_short),
      finished: s.status_short === "FT",
    });
  }
  return bets.map((b) => ({
    id: b.id,
    kind: "virtual",
    plan_id: b.plan_id,
    plan_name: b.plan_name,
    rate_percent: b.rate_percent,
    capital: b.capital,
    selections_count: b.selections_count,
    expected_profit: b.expected_profit,
    expected_payout: b.expected_payout,
    paid_profit: b.paid_profit,
    payout: b.payout,
    pay_from: b.pay_from,
    status: b.status,
    result_note: b.result_note,
    created_at: b.created_at,
    settled_at: b.settled_at,
    selections: byBet.get(b.id) || [],
  }));
}

export async function virtualOverview(env: Env) {
  await ensureVirtualRounds(env);
  const leagues = await env.DB.prepare(
    `SELECT l.id,l.name,l.team_count,
      (SELECT COUNT(*) FROM virtual_teams t WHERE t.league_id=l.id) teams,
      (SELECT COUNT(*) FROM virtual_matches m WHERE m.league_id=l.id) matches,
      (SELECT COUNT(*) FROM virtual_matches m WHERE m.league_id=l.id AND m.status IN ('1H','2H','HT')) live
     FROM virtual_leagues l ORDER BY l.sort_order`,
  ).all<any>();
  return leagues.results || [];
}
