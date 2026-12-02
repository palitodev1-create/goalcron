import type { Env } from "./types";
import { ALLOWED_LEAGUES, dayString, now, sleep } from "./lib";

/**
 * Free ESPN display layer.
 * Used ONLY for the match list and live scores. API-Football remains the
 * source of truth for bet placement and settlement.
 */
export const ESPN_LEAGUES = [
  { slug: "eng.1", league_id: 39, name: "Premier League", country: "England", category: "premier" },
  { slug: "esp.1", league_id: 140, name: "La Liga", country: "Spain", category: "european" },
  { slug: "ita.1", league_id: 135, name: "Serie A", country: "Italy", category: "european" },
  { slug: "ger.1", league_id: 78, name: "Bundesliga", country: "Germany", category: "european" },
  { slug: "fra.1", league_id: 61, name: "Ligue 1", country: "France", category: "european" },
  { slug: "bra.1", league_id: 71, name: "Serie A", country: "Brazil", category: "brazilian" },
  { slug: "uefa.champions", league_id: 2, name: "UEFA Champions League", country: "Europe", category: "european" },
];

export type DisplayMatch = {
  id: number;
  espn_id?: string;
  source: "espn" | "api";
  league_id: number;
  league: string;
  country: string;
  category: string;
  home: { name: string; logo: string };
  away: { name: string; logo: string };
  kickoff: number;
  status: string;
  status_long: string;
  minute: number | null;
  home_goals: number | null;
  away_goals: number | null;
  venue: string;
  city: string;
  live: boolean;
  finished: boolean;
  cancelled: boolean;
  betting: boolean;
  bet_fixture_id: number | null;
};

const LIVE = ["1H", "2H", "HT", "ET", "P", "LIVE"];
const FINAL = ["FT", "AET", "PEN"];

async function readEspn(env: Env, key: string): Promise<any | null> {
  try {
    const row = await env.DB.prepare("SELECT body, fetched_at FROM api_cache WHERE cache_key = ?")
      .bind(key)
      .first<{ body: string; fetched_at: number }>();
    if (!row) return null;
    return { data: JSON.parse(row.body), fetchedAt: row.fetched_at };
  } catch {
    return null;
  }
}

async function writeEspn(env: Env, key: string, body: any) {
  try {
    await env.DB.prepare(
      `INSERT INTO api_cache (cache_key, body, fetched_at, key_used, status, error)
       VALUES (?,?,?, 'ESPN', 200, '')
       ON CONFLICT(cache_key) DO UPDATE SET body=excluded.body, fetched_at=excluded.fetched_at, key_used='ESPN', status=200, error=''`,
    )
      .bind(key, JSON.stringify(body), now())
      .run();
  } catch {
    // cache failures must not break display
  }
}

function parseClock(clock: any): number | null {
  if (typeof clock === "number" && isFinite(clock)) return clock;
  const m = String(clock || "").match(/^(\d+)/);
  return m ? Number(m[1]) : null;
}

function mapStatus(type: any): { short: string; long: string; minute: number | null } {
  const name = String(type?.name || "");
  const state = String(type?.state || "");
  const minute = parseClock(type?.displayClock);
  if (name.includes("POSTPONED")) return { short: "PST", long: "Postponed", minute: null };
  if (name.includes("CANCELED") || name.includes("CANCELLED")) return { short: "CANC", long: "Cancelled", minute: null };
  if (name.includes("SUSPENDED")) return { short: "SUSP", long: "Suspended", minute: null };
  if (name.includes("DELAY")) return { short: "SUSP", long: "Delayed", minute: null };
  if (state === "in" || name === "STATUS_IN_PROGRESS") {
    if (name.includes("HALFTIME") || name.includes("HALF_TIME")) return { short: "HT", long: "Half-time", minute: 45 };
    const m = minute ?? 0;
    return { short: m > 45 ? "2H" : "1H", long: type?.detail || "In progress", minute: m };
  }
  if (name.includes("FINAL_PEN") || name.includes("PEN")) return { short: "PEN", long: "After penalties", minute: null };
  if (name.includes("FINAL_AET") || name.includes("AET")) return { short: "AET", long: "After extra time", minute: null };
  if (state === "post" || type?.completed) return { short: "FT", long: type?.detail || "Full time", minute: 90 };
  return { short: "NS", long: type?.detail || "Scheduled", minute: null };
}

function toMatch(event: any, league: (typeof ESPN_LEAGUES)[number]): DisplayMatch | null {
  const comp = event?.competitions?.[0];
  if (!comp) return null;
  const teams = comp.competitors || [];
  const home = teams.find((t: any) => t.homeAway === "home") || teams[0];
  const away = teams.find((t: any) => t.homeAway === "away") || teams[1];
  if (!home?.team || !away?.team) return null;
  const status = comp.status || event.status || {};
  const st = mapStatus(status.type || {});
  const kickoff = Math.floor(Date.parse(event.date || comp.date || "") / 1000);
  const homeScore = home.score === "" || home.score === undefined ? null : Number(home.score);
  const awayScore = away.score === "" || away.score === undefined ? null : Number(away.score);
  const idNum = Number(String(event.id || "").replace(/\D/g, ""));
  if (!idNum) return null;
  return {
    id: idNum,
    espn_id: String(event.id),
    source: "espn",
    league_id: league.league_id,
    league: league.name,
    country: league.country,
    category: league.category,
    home: { name: home.team.displayName || home.team.name || "Home", logo: home.team.logo || "" },
    away: { name: away.team.displayName || away.team.name || "Away", logo: away.team.logo || "" },
    kickoff: isFinite(kickoff) ? kickoff : 0,
    status: st.short,
    status_long: st.long,
    minute: st.minute,
    home_goals: isFinite(homeScore as number) ? homeScore : null,
    away_goals: isFinite(awayScore as number) ? awayScore : null,
    venue: comp.venue?.fullName || "",
    city: comp.venue?.address?.city || "",
    live: LIVE.includes(st.short),
    finished: FINAL.includes(st.short),
    cancelled: ["PST", "CANC", "ABD", "SUSP"].includes(st.short),
    betting: false,
    bet_fixture_id: null,
  };
}

async function fetchEspnDay(
  env: Env,
  league: (typeof ESPN_LEAGUES)[number],
  date: string,
): Promise<{ matches: DisplayMatch[]; ok: boolean; error?: string }> {
  const compact = date.replace(/-/g, "");
  const isToday = date === dayString(0);
  const ttl = isToday ? 30 : 900;
  const key = `espn:v1:${league.slug}:${compact}`;
  const cached = await readEspn(env, key);
  if (cached && now() - cached.fetchedAt < ttl) {
    return { matches: Array.isArray(cached.data) ? cached.data : [], ok: true };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${compact}&limit=100`,
      { headers: { accept: "application/json" }, signal: controller.signal },
    );
    if (!res.ok) {
      return { matches: cached?.data || [], ok: false, error: `ESPN ${res.status} (${league.slug})` };
    }
    const data: any = await res.json().catch(() => null);
    if (!data || !Array.isArray(data.events)) {
      return { matches: cached?.data || [], ok: false, error: `ESPN malformed (${league.slug})` };
    }
    const matches = data.events.map((e: any) => toMatch(e, league)).filter(Boolean) as DisplayMatch[];
    await writeEspn(env, key, matches);
    return { matches, ok: true };
  } catch (e: any) {
    return { matches: cached?.data || [], ok: false, error: `ESPN ${e?.name === "AbortError" ? "timeout" : String(e?.message || e)}` };
  } finally {
    clearTimeout(timer);
  }
}

/** Fetch ESPN scoreboards for one date or the next N days. */
export async function getEspnMatches(
  env: Env,
  daysOrDate: number | string = 7,
): Promise<{ matches: DisplayMatch[]; ok: boolean; failures: number; requests: number }> {
  const dates: string[] =
    typeof daysOrDate === "string"
      ? [daysOrDate]
      : Array.from({ length: Math.max(1, daysOrDate) }, (_, i) => dayString(i));
  const all: DisplayMatch[] = [];
  let failures = 0;
  let requests = 0;

  for (const date of dates) {
    // fetch the 7 leagues for this date with a small concurrency window
    for (let i = 0; i < ESPN_LEAGUES.length; i += 7) {
      const chunk = ESPN_LEAGUES.slice(i, i + 7);
      const results = await Promise.all(chunk.map((l) => fetchEspnDay(env, l, date)));
      for (const r of results) {
        requests++;
        if (!r.ok) failures++;
        all.push(...r.matches);
      }
      if (i + 7 < ESPN_LEAGUES.length) await sleep(120);
    }
  }

  const seen = new Set<number>();
  const unique = all.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  unique.sort((a, b) => a.kickoff - b.kickoff);
  return { matches: unique, ok: failures < requests || requests === 0, failures, requests };
}

export async function getEspnLive(env: Env): Promise<{ matches: DisplayMatch[]; ok: boolean; failures: number }> {
  const r = await getEspnMatches(env, dayString(0));
  return { matches: r.matches.filter((m) => m.live), ok: r.ok, failures: r.failures };
}

/* ---------------------------- matching to API ---------------------------- */

function normName(name: string): string {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(fc|afc|cf|sc|ac|club|de|the|football|calcio|futebol)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function teamScore(a: string, b: string): number {
  const x = normName(a);
  const y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const xa = x.split(" ").filter((w) => w.length > 2);
  const ya = y.split(" ").filter((w) => w.length > 2);
  if (!xa.length || !ya.length) return 0;
  const set = new Set(xa);
  let hit = 0;
  for (const w of ya) if (set.has(w)) hit++;
  return hit / Math.min(xa.length, ya.length);
}

function sameFixture(a: DisplayMatch, b: any): boolean {
  if (Number(a.league_id) !== Number(b.league_id)) return false;
  if (Math.abs(Number(a.kickoff) - Number(b.kickoff)) > 10 * 3600) return false;
  return teamScore(a.home.name, b.home_name) >= 0.5 && teamScore(a.away.name, b.away_name) >= 0.5;
}

export function mergeApiForBetting(espnMatches: DisplayMatch[], apiRows: any[]): DisplayMatch[] {
  const used = new Set<number>();
  const out = espnMatches.map((m) => {
    const candidate = apiRows.find((row) => !used.has(row.fixture_id) && sameFixture(m, row));
    if (!candidate) return { ...m, betting: false, bet_fixture_id: null };
    used.add(candidate.fixture_id);
    const bettable =
      candidate.status_short === "NS" &&
      Number(candidate.kickoff) > Math.floor(Date.now() / 1000) - 300;
    return {
      ...m,
      bet_fixture_id: candidate.fixture_id,
      betting: bettable,
      api_status: candidate.status_short,
    };
  });

  // API-only fixtures (World Cup / Europa League / fixtures ESPN doesn't cover)
  const apiOnly: DisplayMatch[] = apiRows
    .filter((row) => !used.has(row.fixture_id))
    .filter((row) => ALLOWED_LEAGUES.some((l) => l.id === row.league_id))
    .map((row) => {
      const league = ALLOWED_LEAGUES.find((l) => l.id === row.league_id)!;
      const short = row.status_short;
      return {
        id: Number(row.fixture_id),
        source: "api",
        league_id: row.league_id,
        league: row.league_name,
        country: row.country || league.country,
        category: league.category,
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
        live: LIVE.includes(short),
        finished: FINAL.includes(short),
        cancelled: ["PST", "CANC", "ABD", "SUSP"].includes(short),
        betting: short === "NS" && Number(row.kickoff) > Math.floor(Date.now() / 1000) - 300,
        bet_fixture_id: Number(row.fixture_id),
      };
    });

  return [...out, ...apiOnly];
}

/** Find the ESPN event for a bet selection (used by Watch Live without API quota). */
export async function findEspnForTeams(
  env: Env,
  home: string,
  away: string,
  kickoff: number,
): Promise<DisplayMatch | null> {
  const date = new Date(kickoff * 1000).toISOString().slice(0, 10);
  const r = await getEspnMatches(env, date);
  let best: { m: DisplayMatch; score: number } | null = null;
  for (const m of r.matches) {
    const score = Math.min(teamScore(home, m.home.name), teamScore(away, m.away.name));
    if (score >= 0.5 && (!best || score > best.score)) best = { m, score };
  }
  return best?.m || null;
}
