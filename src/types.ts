export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_NAME: string;
  APP_URL: string;
  SEASON: string;
  TELEGRAM_BOT_USERNAME: string;
  EMAIL_FROM: string;
  API_FOOTBALL_KEY_1?: string;
  API_FOOTBALL_KEY_2?: string;
  SESSION_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  BREVO_API_KEY?: string;
  EMAIL_API_KEY?: string;
  EMAIL_PROVIDER?: string;
}

export type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  password_hash: string;
  role: string;
  referral_code: string;
  referred_by: string | null;
  is_verified: number;
  verification_method: string;
  is_blocked: number;
  telegram_chat_id: string | null;
  telegram_username: string | null;
  telegram_linked: number;
  push_token: string | null;
  withdrawal_network: string | null;
  withdrawal_address: string | null;
  notify_bets: number;
  notify_matches: number;
  notify_wallet: number;
  notify_admin: number;
  notify_announcements: number;
  created_at: number;
  last_login_at: number | null;
};

export type ContextVars = {
  user: UserRow | null;
};
