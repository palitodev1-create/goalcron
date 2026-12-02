# GoalCron — Bet On Every Goal, Live.

A complete, production-deployed football betting platform built on **Cloudflare Workers + D1**, with a mobile-first dark UI (green/black), admin console, betting engine, live scores, wallet ledger, Telegram bot, email, Web Push and live support chat.

- **App (Cloudflare Pages):** https://goalcron.pages.dev
- **Admin console:** https://goalcron.pages.dev/#/admin
- **Worker API / cron backend:** https://goalcron.goalcron.workers.dev
- **Admin email:** `palito.com.usd@gmail.com`
- **Football data:** API-Football v3 (`https://v3.football.api-sports.io`) only.
- **Stack:** TypeScript Worker (Hono), Cloudflare D1 (SQLite), static SPA on Cloudflare Pages, Pages Function API proxy, cron trigger every minute.

---

## Feature map

### User app
- Signup / login / forgot-reset with **email or Telegram** verification codes (6 digits, 10 min, 3 resends / 10 min, 60 s cooldown).
- Unique referral code per user, referral bonus credited when the referee verifies.
- **Two balances:** Deposit (bet-only, never withdrawable) and Withdrawal (winnings, withdrawable).
- Deposits via crypto (admin-configured address + tx hash → admin approval).
- Withdrawals **crypto only** from the withdrawal balance, admin approval, automatic refund on rejection.
- Plans → matches → WIN/LOSS predictions → bet slip with min/max validation → instant stake deduction.
- My Bets with live per-selection status, WON/LOST/REFUNDED, profit & payout.
- Live Match Centre with 10-second cache-refreshed scores, minute, venue, status and a stream provider slot.
- Support live chat (3-second polling), image attachments, typing indicator, seen ticks, offline note.
- Profile: withdrawal method, notification toggles, password, Telegram link, referrals, logout.
- Bottom navigation: Home · Matches · My Bets · Wallet · Support · Profile.

### v2 additions
- **Admin-editable payment methods**: deposit addresses and withdrawal networks live in `payment_methods`; Admin → Payments can add, edit, enable/disable and delete them. User deposit/withdrawal screens use the active methods instantly.
- **Admin messaging**: Admin → Users → send in-app, email or **Telegram** messages to a specific user.
- **Profile pictures**: users and admins can upload an avatar (compressed client-side, stored on the user record). Admin can also set a user's photo.
- **Withdrawal PIN**: users set a 4–6 digit PIN (account password required). Every withdrawal requires the PIN; admin can reset it.
- **Code-based password reset**: from the login page or Profile, request a 6-digit code by email or Telegram and set a new password. Email failures automatically fall back to Telegram if linked.
- **Virtual football**: 310 teams across 4 leagues (80/70/100/60), new round every 3 minutes, 20 matches per league per round, live minute/scores, virtual betting with the same plans/wallet, settlement and notifications, plus Admin → Virtual Teams editing.
- **Analytics engine**: Admin → Analytics tracks GGR, stakes, payouts, deposits, withdrawals, users, conversion, win rate, ARPU, real vs virtual bets, daily series, top users and infrastructure usage.

### Match list + live scores (free display layer)
- **ESPN public scoreboards** power the match list and live scores — no key, no daily quota:
  `eng.1`, `esp.1`, `ita.1`, `ger.1`, `fra.1`, `bra.1`, `uefa.champions`.
- Match cards show league, country, both teams and logos, kickoff (Africa/Lagos), status, live minute and live score.
- ESPN data is cached for **30 seconds** for today and 15 minutes for future dates; the frontend polls every 10 seconds.
- Upcoming fixtures for the next **7 days** are fetched from ESPN.
- **API-Football is now used only for bet validation and settlement** (the two existing keys, with Key 1 → Key 2 fallback). It attaches real API fixture IDs to ESPN matches so bets settle correctly.
- If ESPN fails, the app falls back to API-Football Key 1 → Key 2 → cached matches, and shows the “Live update paused” banner. The page never goes blank.
- Matches that ESPN lists but API-Football does not cover are shown as **Preview only** (no bet buttons) instead of silently failing settlement.

### Betting engine
- Default plans:
  | Plan | Rate | Min | Max |
  |---|---|---|---|
  | Cron 1 | 19% / match | 5 | 10 |
  | Cron 2 | 10% / match | 15 | 25 |
  | Cron 3 | 7% / match | 30 | 50 |
  | Cron 4 | 4% / match | 50 | Unlimited |
- `Profit = Capital × Rate% × total selected matches`; payout = capital + profit.
- Draw fails both WIN and LOSS.
- Postponed/cancelled matches are voided. If remaining valid matches still meet the plan minimum, the bet continues and profit uses the valid count; otherwise the stake is refunded to the original balance.
- Settlement runs in the cron every minute and on demand from Admin → Overview → Settle bets.
- Every bet/selection transition is stored; match start/end and all-matches-ended events are deduplicated in `match_events`.

### Admin console
- Overview: users, staked, paid out, gross profit, pending deposits/withdrawals, active bets, open liability.
- Users: search, wallet view, block/unblock, verify, adjust balance, in-app message, email.
- Plans: create/edit/delete/activate, rates and limits.
- Bets: filter by status, inspect selections/results.
- Deposits & withdrawals: approve/reject with notifications and email.
- Support: ticket inbox, live chat, quick replies, typing indicator, resolve/reopen, online status.
- Announcements: push + Telegram and/or email to all users.
- Settings: wallet limits, referral bonus, seasons, cache TTLs, crypto deposit config, email from, Brevo key, feature toggles, API keys.
- API Health: Key 1 / Key 2 status, last success, last error, requests used today, remaining quota, test keys, switch primary, API call log.

### Notifications
- **Web Push** (VAPID + RFC 8291 `aes128gcm` encryption implemented with WebCrypto) to home screen even when the app is closed.
- **Telegram bot** (`@Goalcron_info_bot`) with `/start`, `/balance`, `/mybets`, `/lastbet`, `/unlink`, plus two-way support relay.
- **Email** (Brevo or Resend) restricted to: verification, deposit notification, withdrawal approval, announcements, admin-sent email.
- Admin alerts for new signup, deposit, withdrawal, support message, large win, API key failure.

---

## Repository layout

```
src/
  index.ts             Worker entry, routing, scheduled handler
  lib.ts               crypto (PBKDF2/session HMAC), money, league constants
  types.ts             Env + row types
  db.ts                settings, wallets, ledger, defaults
  auth.ts              signup/login/verify/reset/profile routes
  routes.ts            wallet, matches, bets, support, push routes
  admin.ts             admin API
  football.ts          key fallback, quota-aware cache, normalisation
  bets.ts              placement + settlement engine
  cron.ts              match events + settlement + admin alerts
  push.ts              VAPID JWT + Web Push encryption
  telegram.ts          Bot API helpers
  telegram-webhook.ts  bot conversation flow + support relay
  notify.ts            unified in-app + push + Telegram dispatcher
  email.ts             Brevo/Resend sender + branded template
migrations/0001_init.sql
public/                SPA (index.html, app.js, styles.css, sw.js, icons)
wrangler.jsonc         Worker, D1, assets, cron config
```

### Database tables
`users`, `wallets`, `plans`, `matches_cache`, `api_cache`, `bets`, `bet_selections`, `transactions`, `deposits`, `withdrawals`, `referrals`, `api_logs`, `api_key_state`, `notifications`, `verification_codes`, `password_resets`, `support_messages`, `support_tickets`, `announcements`, `settings`, `push_subscriptions`, `telegram_states`, `admin_events`, `match_events`.

### API surface (abridged)
```
POST /api/auth/signup | login | verify | resend-code | forgot-password | reset-password
GET  /api/profile/me            PATCH /api/profile/profile
POST /api/profile/withdrawal-method | notifications | change-password
GET  /api/plans                 GET /api/matches?league=&category=&search=&date=&status=
GET  /api/matches/live          GET /api/matches/live?bet_id=
GET  /api/matches/:id           GET /api/standings/:leagueId      GET /api/search?q=
POST /api/bets/place            GET /api/bets/my | /api/bets/:id
GET  /api/virtual/leagues | /teams | /matches
POST /api/virtual/bets/place    GET /api/virtual/bets/my
POST /api/profile/avatar | withdrawal-pin | password-code | reset-password-code
POST /api/admin/payment-methods (CRUD) | /api/admin/virtual/* | /api/admin/analytics
GET  /api/wallet/summary        POST /api/wallet/deposit | withdraw
GET  /api/wallet/transactions | deposits | withdrawals
GET/POST /api/support/messages  POST /api/support/read
GET  /api/push/public-key       POST /api/push/subscribe | unsubscribe | test
POST /api/telegram/webhook
GET  /api/admin/*               POST /api/admin/*
```

---

## Deployment topology

```
Browser → https://goalcron.pages.dev (Cloudflare Pages, static SPA + /api proxy)
        → https://goalcron.goalcron.workers.dev (Worker API, D1, cron, Telegram, Web Push)
```

- The Pages Function `functions/api/[[path]].ts` proxies every `/api/*` request to the Worker, so the SPA is same-origin and no CORS is needed.
- Cron runs on the Worker only (Pages has no cron). Pages production branch is `main`.
- Redeploy commands:

```bash
npx wrangler deploy
npx wrangler pages deploy public --project-name=goalcron --branch=main
```

## Football data: keys, caching, quotas

Only **two** API-Football keys exist:

- `API_FOOTBALL_KEY_1` — always tried first.
- `API_FOOTBALL_KEY_2` — tried only if Key 1 fails (401/403/429, timeout, empty body, invalid-key or rate-limit error).

Both keys are stored as Worker secrets; admin can override them in Settings. Calls are **never** made in parallel.

Every response is cached in `api_cache` and normalised into `matches_cache`. The frontend polls cached data every 10 seconds; the backend calls API-Football at most once per cache window per endpoint. Cache windows are configurable in Admin → Settings (defaults: live 1200 s, fixtures 21600 s, settlement 1800 s) and are deliberately generous because the supplied keys are on the **Free plan** (100 requests/day each, no `next`/`last`, dates limited to the current ±1 day, seasons 2022–2024 only).

Because the Free plan does not expose `next=15` / `last=15` or season 2025 fixtures, GoalCron:
- uses **ESPN for all match-list and live-score display** (see above), so the 100/day API quota is spent only on bet validation/settlement;
- builds the API fixture window from date endpoints (`/fixtures?date=YYYY-MM-DD`);
- automatically falls back from the configured season (2025) to 2024 for season-scoped endpoints such as standings;
- caches plan-restricted empty responses so it does not waste quota;
- serves the last cached data with the banner *“Showing cached matches — live update paused”* when both keys fail.

Email is wired to **Brevo** (`BREVO_API_KEY` worker secret). The supplied account is valid, but Brevo currently returns `403 — SMTP account is not yet activated`; activate SMTP / the sending domain in Brevo, then press **Send test email** in Admin → Settings.

When you upgrade API-Football, set the season back to 2025 in Admin → Settings; no code change is required.

## Leagues
Premier League (39), La Liga (140), Serie A (135), Bundesliga (78), Ligue 1 (61), Brazilian Serie A (71), World Cup (1), UEFA Champions League (2), UEFA Europa League (3).

---

## Local development

```bash
npm install
npx wrangler d1 create goalcron-db          # put the id in wrangler.jsonc
npx wrangler d1 execute goalcron-db --local --file=migrations/0001_init.sql
npx wrangler dev
```

Apply the admin/plans seed (see `scripts/seed.example.sql` for the shape), then open `/api/health`.

## Deployment

```bash
npx wrangler d1 execute goalcron-db --remote --file=migrations/0001_init.sql
npx wrangler secret put API_FOOTBALL_KEY_1
npx wrangler secret put API_FOOTBALL_KEY_2
npx wrangler secret put SESSION_SECRET
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
npx wrangler deploy
```

Register the Telegram webhook:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -H 'content-type: application/json' \
  -d '{"url":"https://<app-domain>/api/telegram/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>","allowed_updates":["message","edited_message"]}'
```

### Required secrets
| Name | Purpose |
|---|---|
| `API_FOOTBALL_KEY_1` / `_2` | Football data (primary / fallback) |
| `SESSION_SECRET` | HMAC-signed session tokens |
| `TELEGRAM_BOT_TOKEN` | Bot API |
| `TELEGRAM_WEBHOOK_SECRET` | Verifies Telegram webhook calls |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Web Push |
| `BREVO_API_KEY` or `EMAIL_API_KEY` | Email delivery (can also be set in Admin → Settings) |

## Operational checklist
1. Admin → Settings → set the **crypto deposit address** and network (deposits are blocked until set).
2. Add a **Brevo** API key and a verified **From** address for email.
3. Replace the placeholder season if/when the API plan supports 2025.
4. Set `TELEGRAM_BOT_USERNAME` if the bot username changes.
5. Keep `API_FOOTBALL_KEY_2` configured for automatic failover.

## Security notes
- Passwords: PBKDF2-SHA256, 100,000 iterations (Cloudflare Workers' maximum), per-user salt.
- Sessions: HMAC-SHA256 signed, 30-day expiry, `Authorization: Bearer` (plus cookie support).
- All wallet mutations are server-side and atomic; deposit balance can never be withdrawn or transferred.
- Admin routes require `role = 'admin'`; support/admin messages are escaped.
- API keys are never returned by the API; only “configured” flags are exposed.
- Withdrawal requests reserve funds immediately; rejection refunds atomically.

## Known platform limits
- API-Football **Free** plan: 100 req/day/key, no `next`/`last`, current ±1 day dates, seasons 2022–2024. This limits how far ahead fixtures can be listed and how often live data can refresh. All caching, fallback and stale banners are built around this.
- Cloudflare cron runs every minute, but upstream refresh is cache-gated, so a minute does not mean an API request.
- Web Push requires HTTPS and user permission; iOS requires the app to be added to the Home Screen.

---

© GoalCron — Bet On Every Goal, Live. 18+ · Bet responsibly.
