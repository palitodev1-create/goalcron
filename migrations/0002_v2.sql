-- GoalCron v2: avatars, withdrawal PIN, reset codes, payment methods, virtual leagues
ALTER TABLE users ADD COLUMN avatar_url TEXT;
ALTER TABLE users ADD COLUMN withdrawal_pin_hash TEXT;
ALTER TABLE users ADD COLUMN withdrawal_pin_at INTEGER;
ALTER TABLE verification_codes ADD COLUMN purpose TEXT NOT NULL DEFAULT 'signup';

CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'deposit',
  name TEXT NOT NULL,
  network TEXT NOT NULL,
  address TEXT,
  details TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pay_kind ON payment_methods(kind, active, sort_order);

INSERT OR IGNORE INTO payment_methods (id, kind, name, network, address, details, active, sort_order, created_at) VALUES
 ('pm_dep_usdt_trc20','deposit','USDT (TRC20)','USDT TRC20','','Send USDT on the TRON network only.',1,1,strftime('%s','now')),
 ('pm_dep_usdt_erc20','deposit','USDT (ERC20)','USDT ERC20','','Send USDT on the Ethereum network only.',0,2,strftime('%s','now')),
 ('pm_wd_usdt_trc20','withdraw','USDT (TRC20)','USDT TRC20','',NULL,1,1,strftime('%s','now')),
 ('pm_wd_usdt_erc20','withdraw','USDT (ERC20)','USDT ERC20','',NULL,1,2,strftime('%s','now')),
 ('pm_wd_btc','withdraw','Bitcoin','BTC','',NULL,1,3,strftime('%s','now')),
 ('pm_wd_eth','withdraw','Ethereum','ETH','',NULL,1,4,strftime('%s','now'));

CREATE TABLE IF NOT EXISTS virtual_leagues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  team_count INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS virtual_teams (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  color TEXT NOT NULL,
  attack INTEGER NOT NULL,
  defense INTEGER NOT NULL,
  form TEXT NOT NULL DEFAULT 'DDDDD',
  last_played_round INTEGER NOT NULL DEFAULT 0,
  played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  goals_for INTEGER NOT NULL DEFAULT 0,
  goals_against INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(league_id, name)
);
CREATE INDEX IF NOT EXISTS idx_vteam_league ON virtual_teams(league_id);

CREATE TABLE IF NOT EXISTS virtual_rounds (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL,
  round_no INTEGER NOT NULL,
  kickoff INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'SCHEDULED',
  created_at INTEGER NOT NULL,
  UNIQUE(league_id, round_no)
);
CREATE INDEX IF NOT EXISTS idx_vround_kick ON virtual_rounds(kickoff);

CREATE TABLE IF NOT EXISTS virtual_matches (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL,
  round_no INTEGER NOT NULL,
  home_team_id TEXT NOT NULL,
  away_team_id TEXT NOT NULL,
  home_name TEXT NOT NULL,
  away_name TEXT NOT NULL,
  home_short TEXT NOT NULL,
  away_short TEXT NOT NULL,
  home_color TEXT NOT NULL,
  away_color TEXT NOT NULL,
  kickoff INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'NS',
  minute INTEGER NOT NULL DEFAULT 0,
  home_goals INTEGER NOT NULL DEFAULT 0,
  away_goals INTEGER NOT NULL DEFAULT 0,
  final_home INTEGER NOT NULL DEFAULT 0,
  final_away INTEGER NOT NULL DEFAULT 0,
  goals_json TEXT NOT NULL DEFAULT '[]',
  stats_applied INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vmatch_kick ON virtual_matches(kickoff);
CREATE INDEX IF NOT EXISTS idx_vmatch_league ON virtual_matches(league_id, kickoff);

CREATE TABLE IF NOT EXISTS virtual_bets (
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
CREATE INDEX IF NOT EXISTS idx_vbet_user ON virtual_bets(user_id, created_at);

CREATE TABLE IF NOT EXISTS virtual_bet_selections (
  id TEXT PRIMARY KEY,
  bet_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  league_name TEXT,
  home_name TEXT,
  away_name TEXT,
  home_short TEXT,
  away_short TEXT,
  home_color TEXT,
  away_color TEXT,
  prediction TEXT NOT NULL,
  kickoff INTEGER,
  status_short TEXT,
  home_goals INTEGER,
  away_goals INTEGER,
  outcome TEXT,
  UNIQUE(bet_id, match_id)
);
CREATE INDEX IF NOT EXISTS idx_vsel_bet ON virtual_bet_selections(bet_id);
