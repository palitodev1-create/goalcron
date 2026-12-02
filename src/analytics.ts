import type { Env } from "./types";
import { now } from "./lib";

type Row = Record<string, any>;

async function rows(env: Env, sql: string, ...args: any[]): Promise<Row[]> {
  const r = await env.DB.prepare(sql).bind(...args).all<Row>();
  return r.results || [];
}

function dayKey(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}

function fillSeries(days: number, maps: Record<string, Record<string, number>>) {
  const out: any[] = [];
  const start = Date.now() - (days - 1) * 86400000;
  for (let i = 0; i < days; i++) {
    const date = dayKey(Math.floor((start + i * 86400000) / 1000));
    const item: any = { date };
    for (const [key, map] of Object.entries(maps)) item[key] = map[date] || 0;
    item.total_stake = (item.stake || 0) + (item.virtual_stake || 0);
    item.total_payouts = (item.payouts || 0) + (item.virtual_payouts || 0);
    item.ggr = item.total_stake - item.total_payouts;
    out.push(item);
  }
  return out;
}

export async function analytics(env: Env, days = 30) {
  const start = now() - days * 86400;
  const seriesStart = dayKey(now() - (days - 1) * 86400);

  const [signupRows, depositRows, withdrawRows, betRows, vbetRows, supportRows] = await Promise.all([
    rows(env, "SELECT date(created_at,'unixepoch') d, COUNT(*) c FROM users WHERE role='user' AND created_at >= ? GROUP BY d", start),
    rows(env, "SELECT date(created_at,'unixepoch') d, COUNT(*) c, SUM(amount) s FROM deposits WHERE status='APPROVED' AND created_at >= ? GROUP BY d", start),
    rows(env, "SELECT date(created_at,'unixepoch') d, COUNT(*) c, SUM(amount) s FROM withdrawals WHERE status='PAID' AND created_at >= ? GROUP BY d", start),
    rows(env, `SELECT date(created_at,'unixepoch') d, COUNT(*) c, SUM(capital) stake,
      SUM(CASE WHEN status='WON' THEN payout ELSE 0 END) payout,
      SUM(CASE WHEN status='WON' THEN 1 ELSE 0 END) won,
      SUM(CASE WHEN status='LOST' THEN 1 ELSE 0 END) lost
      FROM bets WHERE created_at >= ? GROUP BY d`, start),
    rows(env, `SELECT date(created_at,'unixepoch') d, COUNT(*) c, SUM(capital) stake,
      SUM(CASE WHEN status='WON' THEN payout ELSE 0 END) payout,
      SUM(CASE WHEN status='WON' THEN 1 ELSE 0 END) won,
      SUM(CASE WHEN status='LOST' THEN 1 ELSE 0 END) lost
      FROM virtual_bets WHERE created_at >= ? GROUP BY d`, start),
    rows(env, "SELECT date(created_at,'unixepoch') d, COUNT(*) c FROM support_messages WHERE sender_type='user' AND created_at >= ? GROUP BY d", start),
  ]);

  const map = (list: Row[], field: string) => {
    const m: Record<string, number> = {};
    for (const r of list) m[r.d] = Number(r[field] || 0);
    return m;
  };
  const signups = map(signupRows, "c");
  const depositCounts = map(depositRows, "c");
  const deposits = map(depositRows, "s");
  const withdrawals = map(withdrawRows, "s");
  const betCounts = map(betRows, "c");
  const stake = map(betRows, "stake");
  const payouts = map(betRows, "payout");
  const vbetCounts = map(vbetRows, "c");
  const vstake = map(vbetRows, "stake");
  const vpayouts = map(vbetRows, "payout");
  const support = map(supportRows, "c");

  const series = fillSeries(days, {
    signups,
    deposit_count: depositCounts,
    deposits,
    withdrawals,
    bets: betCounts,
    stake,
    payouts,
    virtual_bets: vbetCounts,
    virtual_stake: vstake,
    virtual_payouts: vpayouts,
    support,
  });

  const sum = (k: string) => series.reduce((a, b) => a + Number(b[k] || 0), 0);
  const [users, verified, depositors, bettors, active7, won, lost, pendingDep, pendingWd, openBets, openVirtual, unreadSupport, apiCalls, espnCache] =
    await Promise.all([
      env.DB.prepare("SELECT COUNT(*) c FROM users WHERE role='user'").first<any>(),
      env.DB.prepare("SELECT COUNT(*) c FROM users WHERE role='user' AND is_verified=1").first<any>(),
      env.DB.prepare("SELECT COUNT(DISTINCT user_id) c FROM deposits WHERE status='APPROVED'").first<any>(),
      env.DB.prepare("SELECT COUNT(DISTINCT user_id) c FROM (SELECT user_id FROM bets UNION ALL SELECT user_id FROM virtual_bets)").first<any>(),
      env.DB.prepare("SELECT COUNT(DISTINCT user_id) c FROM (SELECT user_id,created_at FROM bets UNION ALL SELECT user_id,created_at FROM virtual_bets) WHERE created_at >= ?").bind(now() - 7 * 86400).first<any>(),
      env.DB.prepare("SELECT (SELECT COUNT(*) FROM bets WHERE status='WON') + (SELECT COUNT(*) FROM virtual_bets WHERE status='WON') c").first<any>(),
      env.DB.prepare("SELECT (SELECT COUNT(*) FROM bets WHERE status='LOST') + (SELECT COUNT(*) FROM virtual_bets WHERE status='LOST') c").first<any>(),
      env.DB.prepare("SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM deposits WHERE status='PENDING'").first<any>(),
      env.DB.prepare("SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM withdrawals WHERE status='PENDING'").first<any>(),
      env.DB.prepare("SELECT COUNT(*) c FROM bets WHERE status='ACTIVE'").first<any>(),
      env.DB.prepare("SELECT COUNT(*) c FROM virtual_bets WHERE status='ACTIVE'").first<any>(),
      env.DB.prepare("SELECT COALESCE(SUM(unread_admin_count),0) c FROM support_tickets").first<any>(),
      env.DB.prepare("SELECT COUNT(*) c FROM api_logs WHERE created_at >= ?").bind(start).first<any>(),
      env.DB.prepare("SELECT COUNT(*) c FROM api_cache WHERE cache_key LIKE 'espn:%'").first<any>(),
    ]);

  const topUsers = await rows(
    env,
    `SELECT u.id,u.name,u.email,u.avatar_url, COUNT(*) bets, COALESCE(SUM(x.capital),0) stake,
       COALESCE(SUM(CASE WHEN x.status='WON' THEN x.payout ELSE 0 END),0) payout
     FROM (SELECT user_id,capital,status,payout,created_at FROM bets UNION ALL
           SELECT user_id,capital,status,payout,created_at FROM virtual_bets) x
     JOIN users u ON u.id = x.user_id WHERE x.created_at >= ?
     GROUP BY u.id ORDER BY stake DESC LIMIT 10`,
    start,
  );

  const totalUsers = Number(users?.c || 0);
  const totalStaked = sum("stake") + sum("virtual_stake");
  const totalPayout = sum("payouts") + sum("virtual_payouts");

  return {
    range_days: days,
    generated_at: now(),
    series,
    totals: {
      users: totalUsers,
      verified_users: Number(verified?.c || 0),
      new_users: sum("signups"),
      deposits: sum("deposits"),
      deposit_count: sum("deposit_count"),
      withdrawals: sum("withdrawals"),
      staked: totalStaked,
      payouts: totalPayout,
      ggr: totalStaked - totalPayout,
      bets: sum("bets") + sum("virtual_bets"),
      real_bets: sum("bets"),
      virtual_bets: sum("virtual_bets"),
      support_messages: sum("support"),
      won: Number(won?.c || 0),
      lost: Number(lost?.c || 0),
      win_rate: Number(won?.c || 0) + Number(lost?.c || 0) > 0
        ? Math.round((Number(won?.c || 0) / (Number(won?.c || 0) + Number(lost?.c || 0))) * 1000) / 10
        : 0,
      depositors: Number(depositors?.c || 0),
      bettors: Number(bettors?.c || 0),
      active_users_7d: Number(active7?.c || 0),
      deposit_conversion: totalUsers ? Math.round((Number(depositors?.c || 0) / totalUsers) * 1000) / 10 : 0,
      bet_conversion: totalUsers ? Math.round((Number(bettors?.c || 0) / totalUsers) * 1000) / 10 : 0,
      arpu: totalUsers ? Math.round((sum("deposits") / totalUsers)) : 0,
      avg_stake: sum("bets") + sum("virtual_bets") > 0 ? Math.round(totalStaked / (sum("bets") + sum("virtual_bets"))) : 0,
      pending_deposits: Number(pendingDep?.c || 0),
      pending_deposits_amount: Number(pendingDep?.s || 0),
      pending_withdrawals: Number(pendingWd?.c || 0),
      pending_withdrawals_amount: Number(pendingWd?.s || 0),
      active_bets: Number(openBets?.c || 0),
      active_virtual_bets: Number(openVirtual?.c || 0),
      unread_support: Number(unreadSupport?.c || 0),
    },
    top_users: topUsers,
    infrastructure: {
      api_calls: Number(apiCalls?.c || 0),
      espn_cached_leagues_days: Number(espnCache?.c || 0),
    },
  };
}
