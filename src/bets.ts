import type { Env, UserRow } from "./types";
import { LEAGUE_IDS, money, now, uid } from "./lib";
import { credit, debit, getSetting, logTx, notifyTypePref } from "./db";
import { notifyAdmins, notifyUser } from "./notify";
import { listFinishedForSettlement, refreshFixture, refreshLive } from "./football";

export type SelectionInput = { fixture_id: number; prediction: "WIN" | "LOSS" };

export class BetError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function placeBet(
  env: Env,
  user: UserRow,
  input: { plan_id: string; selections: SelectionInput[]; capital: number; pay_from: "deposit" | "withdrawal" },
) {
  const plan = await env.DB.prepare("SELECT * FROM plans WHERE id = ? AND active = 1")
    .bind(input.plan_id)
    .first<any>();
  if (!plan) throw new BetError("This plan is not available. Please refresh the page.");

  if (!Array.isArray(input.selections) || input.selections.length === 0) {
    throw new BetError("Select at least one match for this plan.");
  }
  const ids = input.selections.map((s) => Number(s.fixture_id));
  if (new Set(ids).size !== ids.length) throw new BetError("Each match can only be selected once.");

  const n = ids.length;
  if (n < plan.min_matches) {
    throw new BetError(`This plan needs minimum ${plan.min_matches} matches. You have selected ${n}.`);
  }
  if (n > plan.max_matches) {
    throw new BetError(`This plan allows maximum ${plan.max_matches} matches. You have selected ${n}.`);
  }

  const capital = Math.round(Number(input.capital));
  if (!isFinite(capital) || capital <= 0) throw new BetError("Enter a valid capital amount.");
  const minStake = 100;
  if (capital < minStake) throw new BetError(`Minimum stake is ${money(minStake)}.`);

  const payFrom = input.pay_from === "withdrawal" ? "withdrawal" : "deposit";
  const wallet = await env.DB.prepare("SELECT * FROM wallets WHERE user_id = ?").bind(user.id).first<any>();
  const available = payFrom === "deposit" ? wallet?.deposit_balance || 0 : wallet?.withdrawal_balance || 0;
  if (capital > available) {
    throw new BetError(
      `Insufficient ${payFrom} balance. Available: ${money(available)}. Please deposit or choose another balance.`,
    );
  }

  const placeholders = ids.map(() => "?").join(",");
  const fixtures = await env.DB.prepare(
    `SELECT * FROM matches_cache WHERE fixture_id IN (${placeholders}) AND league_id IN (${LEAGUE_IDS.join(",")})`,
  )
    .bind(...ids)
    .all<any>();
  const rows = fixtures.results || [];
  if (rows.length !== ids.length) throw new BetError("One or more selected matches are no longer available.");

  for (const f of rows) {
    if (["PST", "CANC", "ABD", "FT", "AET", "PEN"].includes(f.status_short)) {
      throw new BetError(`${f.home_name} vs ${f.away_name} is no longer open for betting.`);
    }
    if (f.kickoff && f.kickoff < now() - 300) {
      throw new BetError(`${f.home_name} vs ${f.away_name} has already started.`);
    }
  }

  for (const s of input.selections) {
    if (s.prediction !== "WIN" && s.prediction !== "LOSS") throw new BetError("Invalid prediction selected.");
  }

  const expectedProfit = Math.round((capital * plan.rate_percent) / 100) * n;
  const expectedPayout = capital + expectedProfit;

  const deducted = await debit(env, user.id, payFrom, capital);
  if (!deducted) throw new BetError("Could not deduct stake. Please check your balance and try again.");

  const betId = uid("bet_");
  const statements = [
    env.DB.prepare(
      `INSERT INTO bets (id, user_id, plan_id, plan_name, rate_percent, capital, selections_count,
        expected_profit, expected_payout, pay_from, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?, 'ACTIVE', ?)`,
    ).bind(
      betId,
      user.id,
      plan.id,
      plan.name,
      plan.rate_percent,
      capital,
      n,
      expectedProfit,
      expectedPayout,
      payFrom,
      now(),
    ),
    ...input.selections.map((s) => {
      const f = rows.find((r) => r.fixture_id === Number(s.fixture_id));
      return env.DB.prepare(
        `INSERT INTO bet_selections (id, bet_id, fixture_id, league_id, league_name, home_name, away_name,
          home_logo, away_logo, prediction, kickoff, status_short, home_goals, away_goals)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        uid("sel_"),
        betId,
        Number(s.fixture_id),
        f.league_id,
        f.league_name,
        f.home_name,
        f.away_name,
        f.home_logo,
        f.away_logo,
        s.prediction,
        f.kickoff,
        f.status_short,
        f.home_goals,
        f.away_goals,
      );
    }),
  ];
  await env.DB.batch(statements);
  await logTx(env, user.id, "BET_PLACED", -capital, payFrom, "COMPLETED", betId, `${plan.name} · ${n} matches`);

  if (notifyTypePref(user, "bet")) {
    await notifyUser(env, user.id, {
      title: "Bet placed ✅",
      body: `${plan.name} · ${n} matches · Stake ${money(capital)} · Potential payout ${money(expectedPayout)}.`,
      url: "/#/my-bets",
      type: "bet",
    });
  }

  return {
    id: betId,
    plan_name: plan.name,
    capital,
    selections_count: n,
    expected_profit: expectedProfit,
    expected_payout: expectedPayout,
    status: "ACTIVE",
  };
}

function judge(homeGoals: number, awayGoals: number, prediction: string): boolean {
  if (homeGoals === awayGoals) return false; // draw fails both WIN and LOSS
  if (prediction === "WIN") return homeGoals > awayGoals;
  return homeGoals < awayGoals;
}

export async function settleBets(env: Env, opts: { betId?: string } = {}): Promise<{ settled: number; checked: number }> {
  const query = opts.betId
    ? env.DB.prepare("SELECT * FROM bets WHERE id = ? AND status = 'ACTIVE'").bind(opts.betId)
    : env.DB.prepare("SELECT * FROM bets WHERE status = 'ACTIVE' ORDER BY created_at ASC LIMIT 200");
  const bets = await query.all<any>();
  let settled = 0;
  let checked = 0;

  // refresh in-play data once per cron pass (cache-guarded inside apiFootball)
  const anyLive = await env.DB.prepare(
    "SELECT COUNT(*) as c FROM bets b JOIN bet_selections s ON s.bet_id = b.id WHERE b.status='ACTIVE' AND s.status_short IN ('1H','2H','HT','ET','P','LIVE')",
  ).first<{ c: number }>();
  if ((anyLive?.c || 0) > 0) {
    try {
      await refreshLive(env);
    } catch {
      // cache fallback is fine
    }
  }

  for (const bet of bets.results || []) {
    checked++;
    const sels = await env.DB.prepare("SELECT * FROM bet_selections WHERE bet_id = ?").bind(bet.id).all<any>();
    const list = sels.results || [];
    if (!list.length) continue;

    const ids = list.map((s) => s.fixture_id);
    const fresh = await listFinishedForSettlement(env, ids);
    const byId = new Map(fresh.map((f: any) => [f.id, f]));

    // try to refresh fixtures that kicked off but are not final yet (max 8 per pass)
    let refreshBudget = 8;
    for (const s of list) {
      const f = byId.get(s.fixture_id);
      const stored = await env.DB.prepare("SELECT * FROM matches_cache WHERE fixture_id = ?")
        .bind(s.fixture_id)
        .first<any>();
      const status = f?.status || s.status_short;
      if (!["FT", "AET", "PEN", "PST", "CANC", "ABD"].includes(status) && stored && stored.kickoff < now() - 600 && refreshBudget > 0) {
        refreshBudget--;
        await refreshFixture(env, s.fixture_id);
      }
    }

    const finalRows = await env.DB.prepare(
      `SELECT * FROM matches_cache WHERE fixture_id IN (${ids.map(() => "?").join(",")})`,
    )
      .bind(...ids)
      .all<any>();
    const fm = new Map((finalRows.results || []).map((r) => [r.fixture_id, r]));

    let pending = false;
    let wrong = false;
    let valid = 0;
    const updates: D1PreparedStatement[] = [];

    for (const s of list) {
      const f: any = fm.get(s.fixture_id);
      const short = f?.status_short || s.status_short;
      const hg = f?.home_goals ?? s.home_goals;
      const ag = f?.away_goals ?? s.away_goals;
      let outcome = "PENDING";
      if (["FT", "AET", "PEN"].includes(short) && hg !== null && ag !== null) {
        outcome = judge(hg, ag, s.prediction) ? "CORRECT" : "WRONG";
        valid++;
        if (outcome === "WRONG") wrong = true;
      } else if (["PST", "CANC", "ABD", "SUSP", "INT"].includes(short)) {
        outcome = "VOID";
      } else {
        pending = true;
      }
      updates.push(
        env.DB.prepare(
          "UPDATE bet_selections SET status_short = ?, home_goals = ?, away_goals = ?, outcome = ? WHERE id = ?",
        ).bind(short, hg, ag, outcome, s.id),
      );
    }

    if (updates.length) await env.DB.batch(updates);
    if (pending) continue;

    const plan = await env.DB.prepare("SELECT * FROM plans WHERE id = ?").bind(bet.plan_id).first<any>();
    const minMatches = plan?.min_matches ?? 1;

    if (wrong) {
      await env.DB.prepare(
        "UPDATE bets SET status='LOST', payout=0, paid_profit=0, settled_at=?, result_note=? WHERE id=? AND status='ACTIVE'",
      )
        .bind(now(), "One or more selections were incorrect", bet.id)
        .run();
      await logTx(env, bet.user_id, "BET_LOST", 0, bet.pay_from, "LOST", bet.id, `${bet.plan_name} lost`);
      await notifyUser(env, bet.user_id, {
        title: "Bet lost ❌",
        body: `${bet.plan_name} · ${bet.selections_count} matches. Stake ${money(bet.capital)} was not returned.`,
        url: "/#/my-bets",
        type: "bet",
      });
      settled++;
      continue;
    }

    if (valid < minMatches) {
      await credit(env, bet.user_id, bet.pay_from, bet.capital);
      await env.DB.prepare(
        "UPDATE bets SET status='REFUNDED', payout=?, paid_profit=0, settled_at=?, result_note=? WHERE id=? AND status='ACTIVE'",
      )
        .bind(bet.capital, now(), `${valid} valid matches is below plan minimum (${minMatches}); stake refunded`, bet.id)
        .run();
      await logTx(env, bet.user_id, "BET_REFUND", bet.capital, bet.pay_from, "COMPLETED", bet.id, "Not enough valid matches");
      await notifyUser(env, bet.user_id, {
        title: "Bet refunded ↩️",
        body: `${bet.plan_name}: too many matches were postponed/cancelled. ${money(bet.capital)} returned to your ${bet.pay_from} balance.`,
        url: "/#/wallet",
        type: "bet",
      });
      settled++;
      continue;
    }

    const profit = Math.round((bet.capital * bet.rate_percent) / 100) * valid;
    const payout = bet.capital + profit;
    const updated = await env.DB.prepare(
      "UPDATE bets SET status='WON', payout=?, paid_profit=?, settled_at=?, result_note=? WHERE id=? AND status='ACTIVE'",
    )
      .bind(payout, profit, now(), `${valid}/${bet.selections_count} correct`, bet.id)
      .run();
    if ((updated.meta?.changes || 0) === 0) continue;

    await credit(env, bet.user_id, "withdrawal", payout);
    await logTx(env, bet.user_id, "BET_WON", payout, "withdrawal", "COMPLETED", bet.id, `Profit ${money(profit)}`);
    await notifyUser(env, bet.user_id, {
      title: "Bet won 🎉",
      body: `${bet.plan_name} WON! Profit ${money(profit)} · Payout ${money(payout)} credited to your withdrawal balance.`,
      url: "/#/my-bets",
      type: "bet",
    });

    const threshold = Number(await getSetting(env, "large_win_threshold")) || 50000;
    if (profit >= threshold) {
      const u = await env.DB.prepare("SELECT name, email FROM users WHERE id = ?").bind(bet.user_id).first<any>();
      await notifyAdmins(
        env,
        `Large win: ${u?.name || u?.email || bet.user_id} won ${money(payout)} on ${bet.plan_name} (${valid} matches).`,
      );
    }
    settled++;
  }
  return { settled, checked };
}

export async function getBetsForUser(env: Env, userId: string, status?: string) {
  const rows = status && status !== "ALL"
    ? await env.DB.prepare("SELECT * FROM bets WHERE user_id = ? AND status = ? ORDER BY created_at DESC")
        .bind(userId, status)
        .all<any>()
    : await env.DB.prepare("SELECT * FROM bets WHERE user_id = ? ORDER BY created_at DESC")
        .bind(userId)
        .all<any>();
  const bets = rows.results || [];
  if (!bets.length) return [];
  const ids = bets.map((b) => b.id);
  const sels = await env.DB.prepare(
    `SELECT * FROM bet_selections WHERE bet_id IN (${ids.map(() => "?").join(",")}) ORDER BY kickoff ASC`,
  )
    .bind(...ids)
    .all<any>();
  const byBet = new Map<string, any[]>();
  for (const s of sels.results || []) {
    if (!byBet.has(s.bet_id)) byBet.set(s.bet_id, []);
    byBet.get(s.bet_id)!.push({
      id: s.id,
      fixture_id: s.fixture_id,
      league: s.league_name,
      home: s.home_name,
      away: s.away_name,
      home_logo: s.home_logo,
      away_logo: s.away_logo,
      prediction: s.prediction,
      kickoff: s.kickoff,
      status: s.status_short,
      home_goals: s.home_goals,
      away_goals: s.away_goals,
      outcome: s.outcome,
      live: ["1H", "2H", "HT", "ET", "P", "LIVE"].includes(s.status_short),
      finished: ["FT", "AET", "PEN"].includes(s.status_short),
    });
  }
  return bets.map((b) => ({
    id: b.id,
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
