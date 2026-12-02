-- GoalCron schema (Cloudflare D1 / SQLite)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  country TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  referral_code TEXT NOT NULL UNIQUE,
  referred_by TEXT,
  is_verified INTEGER NOT NULL DEFAULT 0,
  verification_method TEXT NOT NULL DEFAULT 'email',
  is_blocked INTEGER NOT NULL DEFAULT 0,
  telegram_chat_id TEXT,
  telegram_username TEXT,
  telegram_linked INTEGER NOT NULL DEFAULT 0,
  push_token TEXT,
  withdrawal_network TEXT,
  withdrawal_address TEXT,
  notify_bets INTEGER NOT NULL DEFAULT 1,
  notify_matches INTEGER NOT NULL DEFAULT 1,
  notify_wallet INTEGER NOT NULL DEFAULT 1,
  notify_admin INTEGER NOT NULL DEFAULT 1,
  notify_announcements INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_ref ON users(referral_code);

CREATE TABLE IF NOT EXISTS wallets (
  user_id TEXT PRIMARY KEY,
  deposit_balance INTEGER NOT NULL DEFAULT 0,
  withdrawal_balance INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rate_percent REAL NOT NULL,
  min_matches INTEGER NOT NULL,
  max_matches INTEGER NOT NULL DEFAULT 999,
  description TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS matches_cache (
  fixture_id INTEGER PRIMARY KEY,
  league_id INTEGER NOT NULL,
  league_name TEXT NOT NULL,
  country TEXT,
  season INTEGER,
  home_name TEXT NOT NULL,
  away_name TEXT NOT NULL,
  home_logo TEXT,
  away_logo TEXT,
  kickoff INTEGER NOT NULL,
  status_short TEXT NOT NULL,
  status_long TEXT,
  minute INTEGER,
  home_goals INTEGER,
  away_goals INTEGER,
  venue TEXT,
  city TEXT,
  raw TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_matches_kickoff ON matches_cache(kickoff);
CREATE INDEX IF NOT EXISTS idx_matches_league ON matches_cache(league_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches_cache(status_short);

CREATE TABLE IF NOT EXISTS api_cache (
  cache_key TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  key_used TEXT,
  status INTEGER NOT NULL DEFAULT 200,
  error TEXT
);

CREATE TABLE IF NOT EXISTS bets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  rate_percent REAL NOT NULL,
  capital INTEGER NOT NULL,
  selections_count INTEGER NOT NULL,
  expected_profit INTEGER NOT NULL,
  expected_payout INTEGER NOT NULL,
  paid_profit INTEGER,
  payout INTEGER,
  pay_from TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  result_note TEXT,
  created_at INTEGER NOT NULL,
  settled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bets_user ON bets(user_id);
CREATE INDEX IF NOT EXISTS idx_bets_status ON bets(status);

CREATE TABLE IF NOT EXISTS bet_selections (
  id TEXT PRIMARY KEY,
  bet_id TEXT NOT NULL,
  fixture_id INTEGER NOT NULL,
  league_id INTEGER,
  league_name TEXT,
  home_name TEXT,
  away_name TEXT,
  home_logo TEXT,
  away_logo TEXT,
  prediction TEXT NOT NULL,
  kickoff INTEGER,
  status_short TEXT,
  home_goals INTEGER,
  away_goals INTEGER,
  outcome TEXT,
  UNIQUE(bet_id, fixture_id)
);
CREATE INDEX IF NOT EXISTS idx_sel_bet ON bet_selections(bet_id);
CREATE INDEX IF NOT EXISTS idx_sel_fixture ON bet_selections(fixture_id);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  balance_type TEXT,
  status TEXT NOT NULL,
  reference TEXT,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id);

CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'crypto',
  network TEXT,
  tx_hash TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  admin_note TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_dep_user ON deposits(user_id);

CREATE TABLE IF NOT EXISTS withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  network TEXT NOT NULL,
  address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  admin_note TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_wd_user ON withdrawals(user_id);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  referrer_id TEXT NOT NULL,
  referee_id TEXT NOT NULL,
  bonus INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'CREDITED',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS api_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_name TEXT,
  endpoint TEXT NOT NULL,
  status INTEGER,
  ok INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  remaining INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_apilog_created ON api_logs(created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);

CREATE TABLE IF NOT EXISTS verification_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  code TEXT NOT NULL,
  method TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vc_user ON verification_codes(user_id);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open',
  last_message_at INTEGER NOT NULL,
  unread_admin_count INTEGER NOT NULL DEFAULT 0,
  unread_user_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS support_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  sender_type TEXT NOT NULL,
  message TEXT,
  image_url TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sm_user ON support_messages(user_id, created_at);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  send_via TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS telegram_states (
  chat_id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  email TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS api_key_state (
  key_name TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'UNKNOWN',
  last_success_at INTEGER,
  last_error TEXT,
  last_error_at INTEGER,
  remaining INTEGER,
  blocked_until INTEGER
);

CREATE TABLE IF NOT EXISTS admin_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS match_events (
  id TEXT PRIMARY KEY,
  bet_id TEXT NOT NULL,
  fixture_id INTEGER NOT NULL,
  event TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(bet_id, fixture_id, event)
);
