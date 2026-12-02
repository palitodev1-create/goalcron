import type { Env } from "./types";
import { money, now, uid } from "./lib";
import { notifyUser } from "./notify";
import { refreshDaySheets } from "./football";
import { settleBets } from "./bets";
import { notifyAdmins } from "./notify";
import { ensureVirtualRounds, settleVirtualBets } from "./virtual";

const LIVE = ["1H", "2H", "HT", "ET", "P", "LIVE"];
const FINAL = ["FT", "AET", "PEN"];

async function detectMatchEvents(env: Env) {
  const rows = await env.DB.prepare(
    `SELECT s.*, b.user_id, b.plan_name, b.status as bet_status FROM bet_selections s
     JOIN bets b ON b.id = s.bet_id WHERE b.status = 'ACTIVE' LIMIT 500`,
  ).all<any>();

  for (const s of rows.results || []) {
    const f = await env.DB.prepare("SELECT * FROM matches_cache WHERE fixture_id = ?")
      .bind(s.fixture_id)
      .first<any>();
    if (!f) continue;
    const prev = s.status_short || "NS";
    const next = f.status_short;
    const base = `${f.home_name} vs ${f.away_name}`;
    const score = `${f.home_goals ?? 0}-${f.away_goals ?? 0}`;

    const fire = async (event: string, title: string, body: string) => {
      try {
        await env.DB.prepare(
          "INSERT INTO match_events (id, bet_id, fixture_id, event, created_at) VALUES (?,?,?,?,?)",
        )
          .bind(uid("me_"), s.bet_id, s.fixture_id, event, now())
          .run();
        await notifyUser(env, s.user_id, {
          title,
          body,
          url: next && LIVE.includes(next) ? `/#/watch?bet=${s.bet_id}&fixture=${s.fixture_id}` : "/#/my-bets",
          type: "match",
        });
      } catch {
        // duplicate event (already sent) or notification failure
      }
    };

    if (!LIVE.includes(prev) && LIVE.includes(next)) {
      await fire("started", "Match started ⚽️", `${base} has kicked off. Tap to watch live.`);
    }
    if (!FINAL.includes(prev) && FINAL.includes(next)) {
      await fire("ended", "Match ended 🏁", `${base} finished ${score}.`);
    }
    if (prev !== next && (LIVE.includes(next) || FINAL.includes(next))) {
      await env.DB.prepare("UPDATE bet_selections SET status_short = ?, home_goals = ?, away_goals = ? WHERE id = ?")
        .bind(next, f.home_goals, f.away_goals, s.id)
        .run();
    }
  }

  // "All matches on bet ended" notice
  const activeBets = await env.DB.prepare("SELECT * FROM bets WHERE status='ACTIVE' LIMIT 200").all<any>();
  for (const b of activeBets.results || []) {
    const sels = await env.DB.prepare("SELECT * FROM bet_selections WHERE bet_id = ?").bind(b.id).all<any>();
    const list = sels.results || [];
    if (!list.length) continue;
    const allDone = list.every((s: any) => [...FINAL, "PST", "CANC", "ABD", "SUSP", "INT"].includes(s.status_short));
    if (allDone) {
      try {
        await env.DB.prepare(
          "INSERT INTO match_events (id, bet_id, fixture_id, event, created_at) VALUES (?,?,0,'all_ended',?)",
        )
          .bind(uid("me_"), b.id, now())
          .run();
        await notifyUser(env, b.user_id, {
          title: "All matches ended",
          body: `All matches on your ${b.plan_name} bet (${money(b.capital)} stake) have ended. Result is being settled.`,
          url: "/#/my-bets",
          type: "match",
        });
      } catch {
        // already sent
      }
    }
  }
}

export async function runCron(env: Env) {
  try {
    await refreshDaySheets(env);
  } catch {
    // cache fallback
  }
  try {
    await detectMatchEvents(env);
  } catch {
    // ignore
  }
  try {
    const result = await settleBets(env);
    if (result.settled > 0) {
      await notifyAdmins(env, `Settlement run: ${result.settled} bet(s) settled.`);
    }
  } catch {
    // ignore
  }
  try {
    await ensureVirtualRounds(env);
    const vr = await settleVirtualBets(env);
    if (vr.settled > 0) {
      await notifyAdmins(env, `Virtual settlement: ${vr.settled} bet(s) settled.`);
    }
  } catch {
    // virtual engine must never break the cron
  }
  // quota + key failure alert (throttled)
  try {
    const st = await env.DB.prepare("SELECT * FROM api_key_state WHERE key_name='API_FOOTBALL_KEY_1'").first<any>();
    if (st?.status === "FAILED" && st.last_error_at && now() - st.last_error_at < 120) {
      const last = await env.DB.prepare("SELECT value FROM settings WHERE key='last_key_alert_at'").first<any>();
      if (!last || now() - Number(last.value) > 1800) {
        await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('last_key_alert_at', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
          .bind(String(now()))
          .run();
        await notifyAdmins(env, `API Health: Key 1 failed. ${st.last_error?.slice(0, 160) || ""}`);
      }
    }
    const fallback = await env.DB.prepare("SELECT value FROM settings WHERE key='last_key_fallback_at'").first<any>();
    if (fallback?.value && now() - Number(fallback.value) < 180) {
      const last = await env.DB.prepare("SELECT value FROM settings WHERE key='last_fallback_alert_at'").first<any>();
      if (!last || now() - Number(last.value) > 1800) {
        await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('last_fallback_alert_at', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(now())).run();
        await notifyAdmins(env, "API Health: Key 1 failed and Key 2 was used successfully.");
      }
    }
  } catch {
    // ignore
  }
}
