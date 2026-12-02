import type { Env } from "./types";
import { ALLOWED_LEAGUES, LEAGUE_IDS, dayString, now, sleep } from "./lib";
import { getSetting, setSetting } from "./db";

const BASE = "https://v3.football.api-sports.io";

export type ApiResult = {
  data: any;
  stale: boolean;
  keyUsed: string | null;
  error?: string;
  planRestricted?: boolean;
  fetchedAt: number;
};

const inFlight = new Map<string, Promise<ApiResult>>();

async function logApi(
  env: Env,
  keyName: string,
  endpoint: string,
  status: number,
  ok: boolean,
  error: string,
  remaining: number | null,
) {
  try {
    await env.DB.prepare(
      "INSERT INTO api_logs (key_name, endpoint, status, ok, error, remaining, created_at) VALUES (?,?,?,?,?,?,?)",
    )
      .bind(keyName, endpoint, status, ok ? 1 : 0, error, remaining, now())
      .run();
    await env.DB.prepare(
      `INSERT INTO api_key_state (key_name, status, last_success_at, last_error, last_error_at, remaining)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(key_name) DO UPDATE SET
         status = excluded.status,
         last_success_at = COALESCE(excluded.last_success_at, api_key_state.last_success_at),
         last_error = CASE WHEN excluded.last_error IS NOT NULL AND excluded.last_error <> '' THEN excluded.last_error ELSE api_key_state.last_error END,
         last_error_at = CASE WHEN excluded.last_error IS NOT NULL AND excluded.last_error <> '' THEN excluded.last_error_at ELSE api_key_state.last_error_at END,
         remaining = COALESCE(excluded.remaining, api_key_state.remaining)`,
    )
      .bind(
        keyName,
        ok ? "WORKING" : "FAILED",
        ok ? now() : null,
        ok ? "" : error.slice(0, 400),
        ok ? null : now(),
        remaining,
      )
      .run();
  } catch {
    // logging must never break football data
  }
}

async function readCache(env: Env, key: string) {
  return env.DB.prepare("SELECT * FROM api_cache WHERE cache_key = ?")
    .bind(key)
    .first<{ cache_key: string; body: string; fetched_at: number; key_used: string | null; error: string | null }>();
}

async function writeCache(env: Env, key: string, body: any, keyUsed: string) {
  await env.DB.prepare(
    `INSERT INTO api_cache (cache_key, body, fetched_at, key_used, status, error)
     VALUES (?,?,?,?,200,'')
     ON CONFLICT(cache_key) DO UPDATE SET body=excluded.body, fetched_at=excluded.fetched_at, key_used=excluded.key_used, status=200, error=''`,
  )
    .bind(key, JSON.stringify(body), now(), keyUsed)
    .run();
}

async function markCacheError(env: Env, key: string, error: string) {
  await env.DB.prepare("UPDATE api_cache SET error = ? WHERE cache_key = ?").bind(error.slice(0, 400), key).run();
}

async function keyOrder(env: Env): Promise<{ name: string; value: string }[]> {
  const primary = (await getSetting(env, "primary_key")) || "1";
  const k1 = (await getSetting(env, "api_football_key_1")) || env.API_FOOTBALL_KEY_1 || "";
  const k2 = (await getSetting(env, "api_football_key_2")) || env.API_FOOTBALL_KEY_2 || "";
  const list =
    primary === "2"
      ? [
          { name: "API_FOOTBALL_KEY_2", value: k2 },
          { name: "API_FOOTBALL_KEY_1", value: k1 },
        ]
      : [
          { name: "API_FOOTBALL_KEY_1", value: k1 },
          { name: "API_FOOTBALL_KEY_2", value: k2 },
        ];
  return list.filter((k) => !!k.value);
}

function isKeyFailure(status: number, errors: any): boolean {
  if ([401, 403, 429, 500, 502, 503, 504].includes(status)) return true;
  if (!errors) return false;
  const text = JSON.stringify(errors).toLowerCase();
  return (
    text.includes("invalid api key") ||
    text.includes("rate limit") ||
    text.includes("ratelimit") ||
    text.includes("too many requests") ||
    text.includes("suspended") ||
    text.includes("access denied")
  );
}

function isPlanRestriction(errors: any): boolean {
  if (!errors) return false;
  const text = JSON.stringify(errors).toLowerCase();
  return text.includes("free plans do not have access") || text.includes("plan");
}

async function fetchWithKey(env: Env, name: string, value: string, path: string): Promise<{
  ok: boolean;
  status: number;
  data?: any;
  error: string;
  remaining: number | null;
  keyFailure: boolean;
  planRestricted: boolean;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(BASE + path, {
      headers: {
        "x-apisports-key": value,
        "x-rapidapi-host": "v3.football.api-sports.io",
      },
      signal: controller.signal,
    });
    const remainingRaw = res.headers.get("x-ratelimit-requests-remaining");
    const remaining = remainingRaw !== null && remainingRaw !== "" ? Number(remainingRaw) : null;
    let data: any = null;
    let text = "";
    try {
      text = await res.text();
      data = JSON.parse(text);
    } catch {
      return {
        ok: false,
        status: res.status,
        error: `Invalid JSON (${res.status}) ${text.slice(0, 120)}`,
        remaining,
        keyFailure: true,
        planRestricted: false,
      };
    }
    const errors = data?.errors;
    const hasErrors = errors && (Array.isArray(errors) ? errors.length > 0 : Object.keys(errors).length > 0);
    const response = data?.response;
    if (!res.ok) {
      const err = `HTTP ${res.status} ${JSON.stringify(errors || data).slice(0, 250)}`;
      if (res.status === 429) {
        try {
          await env.DB.prepare(
            "INSERT INTO api_logs (key_name, endpoint, status, ok, error, remaining, created_at) VALUES (?,?,?,0,?,?,?)",
          ).bind(name, path, res.status, err, remaining, now()).run();
        } catch {}
      } else {
        await logApi(env, name, path, res.status, false, err, remaining);
      }
      return {
        ok: false,
        status: res.status,
        error: err,
        remaining,
        keyFailure: isKeyFailure(res.status, errors),
        planRestricted: isPlanRestriction(errors),
      };
    }
    if (hasErrors) {
      const err = JSON.stringify(errors).slice(0, 300);
      const plan = isPlanRestriction(errors);
      const throttled = /ratelimit|rate limit|too many requests|per minute/i.test(err);
      if (plan || throttled) {
        // A plan limit is not a key failure: log it without marking the key broken.
        try {
          await env.DB.prepare(
            "INSERT INTO api_logs (key_name, endpoint, status, ok, error, remaining, created_at) VALUES (?,?,?,0,?,?,?)",
          ).bind(name, path, res.status, err, remaining, now()).run();
        } catch {}
      } else {
        await logApi(env, name, path, res.status, false, err, remaining);
      }
      return {
        ok: false,
        status: res.status,
        error: err,
        remaining,
        keyFailure: !plan && isKeyFailure(res.status, errors),
        planRestricted: plan,
      };
    }
    if (!Array.isArray(response)) {
      const err = "Malformed response: missing response array";
      await logApi(env, name, path, res.status, false, err, remaining);
      return { ok: false, status: res.status, error: err, remaining, keyFailure: true, planRestricted: false };
    }
    await logApi(env, name, path, res.status, true, "", remaining);
    return { ok: true, status: res.status, data, error: "", remaining, keyFailure: false, planRestricted: false };
  } catch (e: any) {
    const err = e?.name === "AbortError" ? "Timeout after 5s" : String(e?.message || e);
    await logApi(env, name, path, 0, false, err, null);
    return { ok: false, status: 0, error: err, remaining: null, keyFailure: true, planRestricted: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFootball(
  env: Env,
  path: string,
  opts: { cacheKey?: string; ttl?: number; force?: boolean } = {},
): Promise<ApiResult> {
  const cacheKey = opts.cacheKey || path;
  const ttl = Math.max(30, opts.ttl ?? 900);
  const cached = await readCache(env, cacheKey);
  if (!opts.force && cached && now() - cached.fetched_at < ttl) {
    try {
      return {
        data: JSON.parse(cached.body),
        stale: false,
        keyUsed: cached.key_used,
        error: cached.error || undefined,
        fetchedAt: cached.fetched_at,
      };
    } catch {
      // fall through to refetch
    }
  }
  const lockKey = cacheKey;
  const existing = inFlight.get(lockKey);
  if (existing) return existing;

  const task = (async (): Promise<ApiResult> => {
    const keys = await keyOrder(env);
    let lastError = "No API-Football keys configured";
    let planRestricted = false;
    for (const key of keys) {
      const state = await env.DB.prepare("SELECT * FROM api_key_state WHERE key_name = ?")
        .bind(key.name)
        .first<{ blocked_until: number | null; remaining: number | null }>();
      if (state?.blocked_until && state.blocked_until > now()) continue;
      if (state?.remaining !== null && state?.remaining !== undefined && state.remaining <= 0) continue;
      const r = await fetchWithKey(env, key.name, key.value, path);
      if (r.ok) {
        await writeCache(env, cacheKey, r.data, key.name === "API_FOOTBALL_KEY_1" ? "KEY_1" : "KEY_2");
        if (key.name === "API_FOOTBALL_KEY_2") {
          await setSetting(env, "last_key_fallback_at", String(now()));
        }
        await setSetting(env, "last_successful_fetch", String(now()));
        return { data: r.data, stale: false, keyUsed: key.name, fetchedAt: now() };
      }
      lastError = `${key.name}: ${r.error}`;
      if (r.planRestricted) {
        planRestricted = true;
        break; // a plan limit is not fixed by another key
      }
      if (!r.keyFailure) break;
      if (r.status === 429 || (r.remaining !== null && r.remaining <= 0)) {
        const perMinute = /per minute|minute/i.test(r.error);
        await env.DB.prepare("UPDATE api_key_state SET blocked_until = ? WHERE key_name = ?")
          .bind(now() + (perMinute ? 90 : 3600), key.name)
          .run();
      }
    }
    await markCacheError(env, cacheKey, lastError);
    await setSetting(env, "last_api_error", `${new Date().toISOString()} · ${lastError.slice(0, 300)}`);
    if (planRestricted) {
      // Cache the empty plan-restricted result so we do not burn quota retrying it.
      try {
        await env.DB.prepare(
          "INSERT INTO api_cache (cache_key, body, fetched_at, key_used, status, error) VALUES (?,?,?,?,200,?) ON CONFLICT(cache_key) DO UPDATE SET fetched_at=excluded.fetched_at, error=excluded.error",
        ).bind(cacheKey, JSON.stringify({ response: [] }), now(), null, lastError.slice(0, 300)).run();
      } catch {}
    }
    if (cached) {
      try {
        return {
          data: JSON.parse(cached.body),
          stale: true,
          keyUsed: cached.key_used,
          error: lastError,
          planRestricted,
          fetchedAt: cached.fetched_at,
        };
      } catch {
        // fall through
      }
    }
    return { data: { response: [] }, stale: true, keyUsed: null, error: lastError, planRestricted, fetchedAt: 0 };
  })();

  inFlight.set(lockKey, task);
  try {
    return await task;
  } finally {
    inFlight.delete(lockKey);
  }
}

function toTs(dateStr: string | null | undefined): number {
  if (!dateStr) return 0;
  const t = Date.parse(dateStr);
  return isFinite(t) ? Math.floor(t / 1000) : 0;
}

function num(v: any): number | null {
  return typeof v === "number" ? v : v === null || v === undefined ? null : Number(v);
}

export async function upsertFixtures(env: Env, fixtures: any[]): Promise<number> {
  let count = 0;
  const stmt = env.DB.prepare(
    `INSERT INTO matches_cache
      (fixture_id, league_id, league_name, country, season, home_name, away_name, home_logo, away_logo,
       kickoff, status_short, status_long, minute, home_goals, away_goals, venue, city, raw, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(fixture_id) DO UPDATE SET
       status_short=excluded.status_short, status_long=excluded.status_long, minute=excluded.minute,
       home_goals=excluded.home_goals, away_goals=excluded.away_goals, kickoff=excluded.kickoff,
       venue=excluded.venue, city=excluded.city, raw=excluded.raw, updated_at=excluded.updated_at`,
  );
  const batch: D1PreparedStatement[] = [];
  for (const f of fixtures) {
    if (!f?.fixture?.id || !f?.teams?.home?.name) continue;
    batch.push(
      stmt.bind(
        f.fixture.id,
        f.league?.id ?? 0,
        f.league?.name ?? "Football",
        f.league?.country ?? "",
        f.league?.season ?? null,
        f.teams.home.name,
        f.teams.away?.name ?? "",
        f.teams.home?.logo ?? "",
        f.teams.away?.logo ?? "",
        toTs(f.fixture.date),
        f.fixture.status?.short ?? "NS",
        f.fixture.status?.long ?? "",
        num(f.fixture.status?.elapsed),
        num(f.goals?.home),
        num(f.goals?.away),
        f.fixture.venue?.name ?? "",
        f.fixture.venue?.city ?? "",
        JSON.stringify(f).slice(0, 20000),
        now(),
      ),
    );
    count++;
    if (batch.length >= 50) {
      await env.DB.batch(batch);
      batch.length = 0;
    }
  }
  if (batch.length) await env.DB.batch(batch);
  return count;
}

export async function refreshLive(env: Env, force = false): Promise<ApiResult> {
  const ttl = Number(await getSetting(env, "live_cache_seconds")) || 900;
  const r = await apiFootball(env, "/fixtures?live=all", { cacheKey: "live:all", ttl, force });
  const list = r.data?.response || [];
  if (list.length) await upsertFixtures(env, list);
  return r;
}

export async function refreshDate(env: Env, date: string, ttl: number, force = false): Promise<ApiResult> {
  const r = await apiFootball(env, `/fixtures?date=${date}`, { cacheKey: `date:${date}`, ttl, force });
  const list = r.data?.response || [];
  if (list.length) await upsertFixtures(env, list);
  return r;
}

export async function refreshFixture(env: Env, id: number): Promise<ApiResult> {
  const r = await apiFootball(env, `/fixtures?id=${id}`, { cacheKey: `fixture:${id}`, ttl: 120 });
  const list = r.data?.response || [];
  if (list.length) await upsertFixtures(env, list);
  return r;
}

/** Refresh the day sheets needed for browsing and settlement, respecting quota. */
export async function refreshDaySheets(env: Env, opts: { force?: boolean } = {}): Promise<void> {
  const ttl = Number(await getSetting(env, "settlement_cache_seconds")) || 1200;
  await refreshLive(env, opts.force);
  await refreshDate(env, dayString(0), ttl, opts.force);
  await refreshDate(env, dayString(-1), ttl, opts.force);
}

/** Fetch upcoming fixture days (free API plan has no next=N support). */
export async function refreshUpcoming(env: Env, days = 3, force = false): Promise<void> {
  const ttl = Number(await getSetting(env, "fixtures_cache_seconds")) || 21600;
  for (let i = 0; i < days; i++) {
    await refreshDate(env, dayString(i), ttl, force);
    await sleep(400);
  }
}

function rowToMatch(r: any) {
  const league = ALLOWED_LEAGUES.find((l) => l.id === r.league_id);
  return {
    id: r.fixture_id,
    league_id: r.league_id,
    league: r.league_name,
    country: r.country,
    season: r.season,
    category: league?.category || "clubs",
    home: { name: r.home_name, logo: r.home_logo },
    away: { name: r.away_name, logo: r.away_logo },
    kickoff: r.kickoff,
    status: r.status_short,
    status_long: r.status_long,
    minute: r.minute,
    home_goals: r.home_goals,
    away_goals: r.away_goals,
    venue: r.venue,
    city: r.city,
    live: ["1H", "2H", "HT", "ET", "P", "LIVE"].includes(r.status_short),
    finished: ["FT", "AET", "PEN"].includes(r.status_short),
    cancelled: ["PST", "CANC", "ABD", "SUSP", "INT"].includes(r.status_short),
  };
}

export async function listUpcoming(env: Env, limitPerLeague = 15) {
  const rows = await env.DB.prepare(
    `SELECT * FROM matches_cache
     WHERE league_id IN (${LEAGUE_IDS.join(",")}) AND status_short = 'NS' AND kickoff > ?
     ORDER BY league_id, kickoff ASC`,
  )
    .bind(now() - 3600)
    .all<any>();
  const byLeague = new Map<number, any[]>();
  for (const r of rows.results || []) {
    if (!byLeague.has(r.league_id)) byLeague.set(r.league_id, []);
    const arr = byLeague.get(r.league_id)!;
    if (arr.length < limitPerLeague) arr.push(rowToMatch(r));
  }
  return [...byLeague.values()].flat();
}

export async function listLive(env: Env) {
  const rows = await env.DB.prepare(
    `SELECT * FROM matches_cache WHERE league_id IN (${LEAGUE_IDS.join(",")})
     AND status_short IN ('1H','2H','HT','ET','P','LIVE') ORDER BY kickoff ASC`,
  ).all<any>();
  return (rows.results || []).map(rowToMatch);
}

export async function listByDate(env: Env, date: string) {
  const start = toTs(date + "T00:00:00Z");
  const end = start + 86400;
  const rows = await env.DB.prepare(
    `SELECT * FROM matches_cache WHERE league_id IN (${LEAGUE_IDS.join(",")})
     AND kickoff >= ? AND kickoff < ? ORDER BY kickoff ASC`,
  )
    .bind(start, end)
    .all<any>();
  return (rows.results || []).map(rowToMatch);
}

export async function getMatch(env: Env, id: number) {
  const r = await env.DB.prepare("SELECT * FROM matches_cache WHERE fixture_id = ?").bind(id).first<any>();
  return r ? rowToMatch(r) : null;
}

export async function listFinishedForSettlement(env: Env, fixtureIds: number[]) {
  if (!fixtureIds.length) return [];
  const placeholders = fixtureIds.map(() => "?").join(",");
  const rows = await env.DB.prepare(
    `SELECT * FROM matches_cache WHERE fixture_id IN (${placeholders})`,
  )
    .bind(...fixtureIds)
    .all<any>();
  return (rows.results || []).map(rowToMatch);
}

export async function apiHealth(env: Env) {
  const startOfDay = Math.floor(new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z").getTime() / 1000);
  const states = await env.DB.prepare("SELECT * FROM api_key_state").all<any>();
  const usage = await env.DB.prepare(
    "SELECT key_name, COUNT(*) as calls, SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) as ok_calls FROM api_logs WHERE created_at >= ? GROUP BY key_name",
  )
    .bind(startOfDay)
    .all<any>();
  const lastLog = await env.DB.prepare("SELECT * FROM api_logs ORDER BY id DESC LIMIT 1").first<any>();
  const lastFail = await env.DB.prepare("SELECT * FROM api_logs WHERE ok = 0 ORDER BY id DESC LIMIT 1").first<any>();
  const settings = {
    last_successful_fetch: await getSetting(env, "last_successful_fetch"),
    last_api_error: await getSetting(env, "last_api_error"),
    primary_key: (await getSetting(env, "primary_key")) || "1",
    live_cache_seconds: await getSetting(env, "live_cache_seconds"),
    fixtures_cache_seconds: await getSetting(env, "fixtures_cache_seconds"),
  };
  const map = (name: string) => {
    const s = states.results?.find((x) => x.key_name === name);
    const u = usage.results?.find((x) => x.key_name === name);
    const headerRemaining = s?.remaining;
    const usedToday = u?.calls || 0;
    return {
      name,
      configured: !!(name === "API_FOOTBALL_KEY_1" ? env.API_FOOTBALL_KEY_1 : env.API_FOOTBALL_KEY_2),
      status: s?.status || "UNKNOWN",
      last_success_at: s?.last_success_at || null,
      last_error: s?.last_error || null,
      last_error_at: s?.last_error_at || null,
      requests_used_today: usedToday,
      requests_remaining: headerRemaining ?? Math.max(0, 100 - usedToday),
      ok_calls_today: u?.ok_calls || 0,
    };
  };
  return {
    key1: map("API_FOOTBALL_KEY_1"),
    key2: map("API_FOOTBALL_KEY_2"),
    primary_key: settings.primary_key,
    last_successful_fetch: settings.last_successful_fetch || null,
    last_error: settings.last_api_error || null,
    last_request: lastLog || null,
    last_failure: lastFail || null,
    cache: { live_seconds: Number(settings.live_cache_seconds) || 900, fixtures_seconds: Number(settings.fixtures_cache_seconds) || 3600 },
  };
}
