/* GoalCron app shell, auth, home */
const S = {
  token: localStorage.getItem("gc_token") || "",
  user: null,
  config: null,
  plans: [],
  matchesCache: [],
  matchesAt: 0,
  filters: { category: "all", search: "", status: "" },
  slip: JSON.parse(localStorage.getItem("gc_slip") || "null"),
  admin: { tab: "overview", cache: {} },
  timers: [],
  support: { messages: [], ticket: null, at: 0, lastCount: 0 },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const money = (c) => {
  const n = Number(c || 0) / 100;
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dateStr = (ts) => ts ? new Date(ts * 1000).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
const timeStr = (ts) => ts ? new Date(ts * 1000).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
const initials = (n) => (n || "G").split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase();
const qs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");

const I = {
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-7h6v7"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="m12 7 3.5 2.5-1.3 4.2h-4.4L8.5 9.5z"/><path d="M12 3v4M4.2 9.5 8.5 9.5M19.8 9.5h-4.3M7 19l1.5-4M17 19l-1.5-4"/>',
  ticket: '<path d="M3 9V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v3a3 3 0 0 0 0 6v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a3 3 0 0 0 0-6Z"/><path d="M13 5v14" stroke-dasharray="2 3"/>',
  wallet: '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M3 7V6a2 2 0 0 1 2-2h12"/><circle cx="17" cy="13.5" r="1.3"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6a8 8 0 1 1 18-5Z"/><path d="M8 11h8M8 14h5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 6-3 7-3 7h18s-3-1-3-7"/><path d="M10 21h4"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M17 4.5a3.5 3.5 0 0 1 0 7M19 15c2 .6 3 2 3 4"/>',
  plans: '<path d="M4 5h16M4 12h16M4 19h10"/>',
  deposit: '<path d="M12 3v13M7 11l5 5 5-5"/><path d="M4 21h16"/>',
  withdraw: '<path d="M12 21V8M7 13l5-5 5 5"/><path d="M4 3h16"/>',
  megaphone: '<path d="M3 11v3l4 1 9 5V5L7 10l-4 1Z"/><path d="M18 8a4 4 0 0 1 0 8"/>',
  health: '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 4.6 15a1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9 4.6 1.6 1.6 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.6 1.6 0 0 0 19.4 9c.2.6.7 1 1.5 1h.1a2 2 0 1 1 0 4H21a1.6 1.6 0 0 0-1.5 1Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 13 4 4L19 7"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-5-5L5 21"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
  tv: '<rect x="2" y="5" width="20" height="13" rx="2"/><path d="m8 22 4-4 4 4"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
};
const icon = (name, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[name] || I.ball}</svg>`;

function toast(msg, type = "") {
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => { el.style.opacity = "0"; el.style.transition = ".3s"; setTimeout(() => el.remove(), 320); }, 3800);
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (S.token) headers.Authorization = "Bearer " + S.token;
  if (opts.body && !(opts.body instanceof FormData)) headers["content-type"] = "application/json";
  const res = await fetch("/api" + path, { ...opts, headers, body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body });
  let data = null;
  try { data = await res.json(); } catch { data = {}; }
  if (res.status === 401 && S.token) {
    logout(false);
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function saveToken(t) { S.token = t; localStorage.setItem("gc_token", t); }
function logout(redirect = true) {
  S.token = ""; S.user = null;
  localStorage.removeItem("gc_token");
  if (redirect) { location.hash = "#/auth"; render(); }
}
function saveSlip() { localStorage.setItem("gc_slip", JSON.stringify(S.slip)); }

function modal(html, opts = {}) {
  const root = $("#modal-root");
  root.innerHTML = `<div class="overlay" id="ovl"><div class="modal">${html}</div></div>`;
  const close = () => { root.innerHTML = ""; };
  $("#ovl").addEventListener("click", (e) => { if (e.target.id === "ovl" && opts.dismiss !== false) close(); });
  root.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));
  return { close, root };
}

function killTimers() { S.timers.forEach((t) => clearInterval(t)); S.timers = []; }
function timer(fn, ms) { const t = setInterval(fn, ms); S.timers.push(t); return t; }

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast("Copied to clipboard"); }
  catch { toast("Copy failed — long press to copy", "error"); }
}

/* --------------------------- boot / router --------------------------- */

async function boot() {
  try { S.config = await (await fetch("/api/config")).json(); } catch {}
  if (S.token) {
    try {
      const me = await api("/me");
      S.user = me.user;
    } catch { S.token = ""; localStorage.removeItem("gc_token"); }
  }
  window.addEventListener("hashchange", () => { killTimers(); render(); });
  if (!location.hash) location.hash = S.user ? "#/home" : "#/auth";
  render();
  registerSW();
}

function route() {
  const raw = (location.hash || "#/auth").slice(1);
  const [path, query] = raw.split("?");
  return { path: path || "/auth", params: new URLSearchParams(query || "") };
}

function shell(content, active) {
  const u = S.user;
  const nav = [
    ["home", "Home", "home", "/home"],
    ["matches", "Matches", "ball", "/matches"],
    ["my-bets", "My Bets", "ticket", "/my-bets"],
    ["wallet", "Wallet", "wallet", "/wallet"],
    ["support", "Support", "chat", "/support"],
    ["profile", "Profile", "user", "/profile"],
  ];
  return `
  <div class="shell">
    <header class="topbar">
      <a class="brand" href="#/home">
        <div class="mark">G</div>
        <div><div class="name">GoalCron</div><div class="tag">BET ON EVERY GOAL, LIVE.</div></div>
      </a>
      <div class="wallet-pills">
        <a class="wpill dep" href="#/wallet"><span>Deposit</span><b>${money(u?.deposit_balance)}</b></a>
        <a class="wpill wd" href="#/wallet"><span>Withdrawal</span><b>${money(u?.withdrawal_balance)}</b></a>
      </div>
      <button class="icon-btn" id="btn-notif" aria-label="Notifications">${icon("bell")}<i class="badge-dot hidden" id="notif-dot"></i></button>
    </header>
    <main class="page" id="page">${content}</main>
    <nav class="bottomnav"><div class="inner">
      ${nav.map(([id, label, ic, href]) => `<a class="navitem ${active === id ? "active" : ""}" href="#${href}">${icon(ic)}<span>${label}</span></a>`).join("")}
    </div></nav>
  </div>`;
}

function render() {
  killTimers();
  const { path, params } = route();
  const pub = ["/auth", "/verify", "/forgot", "/reset"];
  if (!S.user && !pub.some((p) => path.startsWith(p))) {
    location.hash = "#/auth";
    return;
  }
  if (S.user && path === "/auth") { location.hash = "#/home"; return; }

  if (path === "/auth") return renderAuth("login");
  if (path === "/verify") return renderVerify(params);
  if (path === "/forgot") return renderForgot();
  if (path === "/reset") return renderReset(params);
  if (path === "/home" || path === "/") return renderHome();
  if (path === "/matches") return renderMatches(null);
  if (path === "/virtual") return renderVirtual();
  if (path.startsWith("/bet/")) return renderMatches(path.split("/")[2]);
  if (path === "/my-bets") return renderMyBets();
  if (path === "/wallet") return renderWallet();
  if (path === "/support") return renderSupport();
  if (path === "/profile") return renderProfile();
  if (path === "/notifications") return renderNotifications();
  if (path === "/watch") return renderWatch(params);
  if (path.startsWith("/admin")) return renderAdminShell(params.get("tab") || "overview");
  location.hash = "#/home";
}

function mount(html, active) {
  $("#app").innerHTML = shell(html, active);
  const bell = $("#btn-notif");
  if (bell) bell.addEventListener("click", () => { location.hash = "#/notifications"; });
  loadNotifDot();
}

async function loadNotifDot() {
  if (!S.user) return;
  try {
    const d = await api("/profile/notifications");
    const dot = $("#notif-dot");
    if (dot) dot.classList.toggle("hidden", !d.unread);
  } catch {}
}

/* ------------------------------- AUTH ------------------------------- */

const COUNTRIES = ["Nigeria","Ghana","Kenya","South Africa","Egypt","Morocco","Tanzania","Uganda","Cameroon","Ivory Coast","Senegal","Zambia","Zimbabwe","Rwanda","Ethiopia","United Kingdom","Ireland","United States","Canada","Brazil","Argentina","Mexico","Colombia","Chile","Peru","Spain","Portugal","France","Germany","Italy","Netherlands","Belgium","Switzerland","Sweden","Norway","Denmark","Poland","Turkey","Greece","Russia","Ukraine","United Arab Emirates","Saudi Arabia","Qatar","India","Pakistan","Bangladesh","Indonesia","Malaysia","Singapore","Philippines","Australia","New Zealand","Japan","South Korea","China","Other"];

function authFrame(inner) {
  $("#app").innerHTML = `<div class="auth"><div class="auth-card">
    <div class="auth-logo"><div class="mark">G</div><div><h1>GoalCron</h1><p>BET ON EVERY GOAL, LIVE.</p></div></div>
    ${inner}
    <div class="auth-foot">© ${new Date().getFullYear()} GoalCron · 18+ only · Bet responsibly.<br>Football data by API-Football</div>
  </div></div>`;
}

function renderAuth(mode = "login") {
  const login = mode === "login";
  authFrame(`
    <div class="auth-tabs">
      <button class="${login ? "active" : ""}" data-mode="login">Log in</button>
      <button class="${!login ? "active" : ""}" data-mode="signup">Create account</button>
    </div>
    <div class="card">
      <div id="auth-err"></div>
      ${login ? `
        <form id="login-form" autocomplete="on">
          <div class="field"><label class="label">Email</label><input class="input" type="email" name="email" placeholder="you@email.com" required /></div>
          <div class="field"><label class="label">Password</label><input class="input" type="password" name="password" placeholder="Your password" required /></div>
          <button class="btn block" type="submit">Log in</button>
        </form>
        <div class="row between" style="margin-top:12px">
          <a class="small green" href="#/forgot">Forgot password?</a>
          <span class="small dim">New here? <a class="green b" href="#/auth" data-mode="signup">Sign up</a></span>
        </div>
      ` : `
        <form id="signup-form">
          <div class="field"><label class="label">Full name</label><input class="input" name="name" placeholder="Your name" required /></div>
          <div class="field"><label class="label">Email</label><input class="input" type="email" name="email" placeholder="you@email.com" required /></div>
          <div class="field"><label class="label">Phone number</label><input class="input" name="phone" placeholder="+234 800 000 0000" required /></div>
          <div class="field"><label class="label">Country</label><select class="input" name="country" required>${COUNTRIES.map((c) => `<option value="${c}">${c}</option>`).join("")}</select></div>
          <div class="field"><label class="label">Referral code (optional)</label><input class="input" name="referral_code" placeholder="e.g. JOHN4X" style="text-transform:uppercase" /></div>
          <div class="field"><label class="label">Password</label><input class="input" type="password" name="password" minlength="6" placeholder="Minimum 6 characters" required /></div>
          <div class="field"><label class="label">Receive verification code via</label>
            <div class="methods">
              <button type="button" class="method active" data-method="email"><b>Email</b><span>Code to your inbox</span></button>
              <button type="button" class="method" data-method="telegram"><b>Telegram</b><span>@${esc((S.config?.telegram_username || "@Goalcron_info_bot").replace("@", ""))}</span></button>
            </div>
            <input type="hidden" name="verification_method" value="email" />
          </div>
          <button class="btn block" type="submit">Create my account</button>
        </form>
      `}
    </div>
    <div class="benefits">
      <div class="benefit"><b>✓</b> Live scores from 9 top leagues</div>
      <div class="benefit"><b>✓</b> Win or Loss plans with fixed, transparent rates</div>
      <div class="benefit"><b>✓</b> Crypto withdrawals from your winnings balance</div>
    </div>
  `);
  $$(".auth-tabs button, [data-mode]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); renderAuth(b.dataset.mode); }));
  $$(".method").forEach((b) => b.addEventListener("click", () => {
    $$(".method").forEach((m) => m.classList.remove("active"));
    b.classList.add("active");
    $('input[name="verification_method"]').value = b.dataset.method;
  }));
  const err = (m) => { $("#auth-err").innerHTML = `<div class="err" style="margin-bottom:12px">${esc(m)}</div>`; };

  if (login) {
    $("#login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const btn = e.target.querySelector("button[type=submit]");
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Logging in…';
      try {
        const d = await api("/auth/login", { method: "POST", body: { email: f.get("email"), password: f.get("password") } });
        saveToken(d.token); S.user = d.user;
        toast("Welcome back, " + d.user.name.split(" ")[0]);
        location.hash = "#/home"; render();
        maybeAskPush();
      } catch (ex) {
        btn.disabled = false; btn.textContent = "Log in";
        if (ex.data?.needs_verification) {
          sessionStorage.setItem("gc_verify_email", ex.data.email || f.get("email"));
          sessionStorage.setItem("gc_verify_method", ex.data.verification_method || "email");
          location.hash = "#/verify"; return;
        }
        err(ex.message);
      }
    });
  } else {
    $("#signup-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const btn = e.target.querySelector("button[type=submit]");
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Creating account…';
      try {
        const body = Object.fromEntries(f.entries());
        const d = await api("/auth/signup", { method: "POST", body });
        sessionStorage.setItem("gc_verify_email", d.email);
        sessionStorage.setItem("gc_verify_method", d.verification_method);
        sessionStorage.setItem("gc_signup_msg", d.message || "");
        if (d.verification_method === "none") {
          toast("Account created. You can log in now.");
          renderAuth("login"); return;
        }
        location.hash = "#/verify";
      } catch (ex) {
        btn.disabled = false; btn.textContent = "Create my account";
        err(ex.message);
      }
    });
  }
}

function renderVerify(params) {
  const email = params.get("email") || sessionStorage.getItem("gc_verify_email") || "";
  const method = sessionStorage.getItem("gc_verify_method") || "email";
  const msg = sessionStorage.getItem("gc_signup_msg") || "";
  const tg = (S.config?.telegram_username || "@Goalcron_info_bot");
  authFrame(`
    <div class="card glow">
      <div class="row" style="margin-bottom:6px"><div class="tx-ico">${icon("shield")}</div><div><b>Verify your account</b><div class="tiny dim">${esc(email)}</div></div></div>
      ${msg ? `<div class="okbox" style="margin:10px 0">${esc(msg)}</div>` : ""}
      ${method === "telegram" ? `
        <div class="notice" style="margin:10px 0">
          <b>Telegram verification</b><br>
          1. Open Telegram and search <b>${esc(tg)}</b><br>
          2. Tap <b>START</b> and send your email <b>${esc(email)}</b><br>
          3. Your 6-digit code will arrive in Telegram.
        </div>
        <a class="btn ghost block" style="margin-bottom:10px" target="_blank" rel="noopener" href="https://t.me/${esc(tg.replace("@", ""))}">Open Telegram</a>
        <button class="btn block" id="linked-btn">I have linked Telegram — resend code</button>
      ` : `<div class="hint" style="margin-bottom:10px">Enter the 6-digit code sent to your email.</div>`}
      <div class="divider"></div>
      <div id="verify-err"></div>
      <form id="verify-form">
        <div class="field"><label class="label">6-digit code</label><input class="input" name="code" inputmode="numeric" maxlength="6" placeholder="000000" style="letter-spacing:8px;font-size:20px;text-align:center;font-weight:800" required /></div>
        <button class="btn block" type="submit">Verify & continue</button>
      </form>
      <button class="btn ghost block" style="margin-top:10px" id="tg-alt">Verify via Telegram instead</button>
      <div class="row between" style="margin-top:12px">
        <button class="small green" id="resend">Resend code</button>
        <a class="small dim" href="#/auth">Back to login</a>
      </div>
    </div>
  `);
  const err = (m) => { $("#verify-err").innerHTML = `<div class="err" style="margin-bottom:10px">${esc(m)}</div>`; };
  const doResend = async (method) => {
    try {
      const d = await api("/auth/resend-code", { method: "POST", body: { email, method } });
      toast(d.message || "Code sent");
      if (d.needs_telegram_link) {
        sessionStorage.setItem("gc_verify_method", "telegram");
        toast("Link Telegram first, then tap the button again.", "warn");
        location.hash = "#/verify"; render();
      } else if (method === "telegram") {
        sessionStorage.setItem("gc_verify_method", "telegram");
        location.hash = "#/verify"; render();
      }
    } catch (ex) { err(ex.message); }
  };
  $("#resend").addEventListener("click", () => doResend(method === "telegram" ? "telegram" : undefined));
  $("#tg-alt")?.addEventListener("click", () => doResend("telegram"));
  const lb = $("#linked-btn");
  if (lb) lb.addEventListener("click", () => doResend("telegram"));
  $("#verify-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = new FormData(e.target).get("code");
    try {
      const d = await api("/auth/verify", { method: "POST", body: { email, code } });
      saveToken(d.token); S.user = d.user;
      sessionStorage.removeItem("gc_verify_email");
      toast("Account verified 🎉");
      location.hash = "#/home"; render();
      maybeAskPush();
    } catch (ex) { err(ex.message); }
  });
}

function renderForgot(mode = "link") {
  authFrame(`<div class="card">
    <h2 style="margin:0 0 4px;font-size:18px">Reset your password</h2>
    <p class="small muted" style="margin:0 0 12px">Choose how you want to recover your account.</p>
    <div class="auth-tabs" style="margin-bottom:12px">
      <button class="${mode === "link" ? "active" : ""}" id="fg-link">Email link</button>
      <button class="${mode === "code" ? "active" : ""}" id="fg-code">6-digit code</button>
    </div>
    <div id="ferr"></div>
    ${mode === "link" ? `
      <form id="forgot-form"><div class="field"><label class="label">Email</label><input class="input" type="email" name="email" required placeholder="you@email.com" /></div>
      <button class="btn block">Send reset link</button></form>` : `
      <form id="fcode-form">
        <div class="field"><label class="label">Email</label><input class="input" type="email" name="email" required placeholder="you@email.com" /></div>
        <div class="field"><label class="label">Send code via</label><select class="input" id="fcode-method"><option value="email">Email</option><option value="telegram">Telegram</option></select></div>
        <button class="btn ghost block" type="button" id="fcode-send">Send 6-digit code</button>
      </form>
      <div class="divider"></div>
      <form id="fcode-reset">
        <div class="field"><label class="label">6-digit code</label><input class="input" name="code" maxlength="6" inputmode="numeric" required /></div>
        <div class="field"><label class="label">New password</label><input class="input" type="password" name="password" minlength="6" required /></div>
        <button class="btn block">Reset password</button>
      </form>`}
    <div class="small dim" style="margin-top:12px;text-align:center"><a href="#/auth">← Back to login</a></div>
  </div>`);
  $("#fg-link").addEventListener("click", () => renderForgot("link"));
  $("#fg-code").addEventListener("click", () => renderForgot("code"));
  const err = (m) => { $("#ferr").innerHTML = `<div class="err" style="margin-bottom:10px">${esc(m)}</div>`; };
  $("#forgot-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const d = await api("/auth/forgot-password", { method: "POST", body: { email: new FormData(e.target).get("email") } });
      $("#ferr").innerHTML = `<div class="okbox" style="margin-bottom:10px">${esc(d.message)}</div>`;
    } catch (ex) { err(ex.message); }
  });
  $("#fcode-send")?.addEventListener("click", async () => {
    const email = $("#fcode-form input[name=email]").value.trim();
    if (!email) return err("Enter your email first.");
    try {
      const d = await api("/auth/forgot-password-code", { method: "POST", body: { email, method: $("#fcode-method").value } });
      $("#ferr").innerHTML = `<div class="okbox" style="margin-bottom:10px">${esc(d.message)}</div>`;
    } catch (ex) { err(ex.message); }
  });
  $("#fcode-reset")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await api("/auth/reset-password-code", { method: "POST", body: { email: $("#fcode-form input[name=email]").value.trim(), code: f.get("code"), password: f.get("password") } });
      $("#ferr").innerHTML = `<div class="okbox" style="margin-bottom:10px">${esc(d.message)}</div>`;
    } catch (ex) { err(ex.message); }
  });
}

function renderReset(params) {
  authFrame(`<div class="card">
    <h2 style="margin:0 0 12px;font-size:18px">Choose a new password</h2>
    <div id="rerr"></div>
    <form id="reset-form"><div class="field"><label class="label">New password</label><input class="input" type="password" name="password" minlength="6" required /></div>
    <button class="btn block">Update password</button></form>
  </div>`);
  $("#reset-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const d = await api("/auth/reset-password", { method: "POST", body: { token: params.get("token"), password: new FormData(e.target).get("password") } });
      toast(d.message);
      location.hash = "#/auth";
    } catch (ex) { $("#rerr").innerHTML = `<div class="err" style="margin-bottom:10px">${esc(ex.message)}</div>`; }
  });
}

/* ------------------------------- HOME ------------------------------- */

async function refreshMe() {
  try { const d = await api("/me"); S.user = d.user; } catch {}
}

async function renderHome() {
  await refreshMe();
  let plans = [];
  try { const d = await api("/plans"); plans = d.plans; S.plans = d.plans; } catch (e) { toast(e.message, "error"); }
  let live = [];
  try { const d = await api("/matches/live"); live = d.matches || []; } catch {}
  const total = (S.user?.deposit_balance || 0) + (S.user?.withdrawal_balance || 0);
  mount(`
    <div class="hero">
      <div class="row between">
        <div>
          <div class="tiny dim" style="letter-spacing:1px;font-weight:700">TOTAL BALANCE</div>
          <div class="balance-total"><b>${money(total)}</b><small>USD</small></div>
        </div>
        <div class="pill ${live.length ? "live" : ""}">${live.length ? '<span class="dot"></span>' : ""}${live.length} LIVE</div>
      </div>
      <div class="bal-split">
        <div class="bal-box"><span>Deposit balance</span><b class="green">${money(S.user?.deposit_balance)}</b></div>
        <div class="bal-box"><span>Withdrawal balance</span><b class="lime">${money(S.user?.withdrawal_balance)}</b></div>
      </div>
      <div class="row" style="gap:8px;margin-top:12px">
        <a class="btn block" href="#/wallet">Deposit</a>
        <a class="btn ghost block" href="#/wallet?tab=withdraw">Withdraw</a>
      </div>
    </div>

    <div class="section-title"><h2>Live right now</h2><a class="link" href="#/matches">All matches →</a></div>
    ${live.length ? `<div class="live-strip">${live.slice(0, 8).map(liveMini).join("")}</div>` : `<div class="card tight small muted">No matches are live at this moment. Check upcoming fixtures below.</div>`}

    <a class="card glow" href="#/virtual" style="display:block;margin-top:14px;border-color:rgba(198,255,74,.3);background:radial-gradient(500px 180px at 90% 0%,rgba(198,255,74,.12),#0a1710)">
      <div class="row between"><div><div class="pill" style="color:var(--lime);border-color:rgba(198,255,74,.35);background:rgba(198,255,74,.08)">🎮 VIRTUAL</div>
      <b style="display:block;font-size:16px;margin-top:7px">310 teams · 80 matches every 3 minutes</b>
      <div class="tiny muted" style="margin-top:3px">Four virtual leagues. Live scores. Same plans, same payouts.</div></div>
      <span style="color:var(--lime)">${icon("arrow")}</span></div>
    </a>
    <div class="section-title"><h2>Betting plans</h2><span class="tiny dim">9 leagues · fixed rates</span></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))">
      ${plans.map(planCard).join("") || `<div class="card small muted">No plans are active right now. Please check back shortly.</div>`}
    </div>

    <div class="section-title"><h2>How GoalCron works</h2></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr))">
      ${[
        ["1", "Pick a plan", "Choose the rate and the number of matches that fits your stake."],
        ["2", "Predict Win or Loss", "For every match, call the home club to win — or to lose."],
        ["3", "Get paid", "All correct? Your capital + profit lands in your withdrawal balance."],
      ].map(([n, t, d]) => `<div class="card tight"><div class="row"><div class="tx-ico" style="color:var(--green);font-weight:900">${n}</div><div><b class="small">${t}</b><div class="tiny muted" style="margin-top:3px">${d}</div></div></div></div>`).join("")}
    </div>
    <div class="notice" style="margin-top:14px">Deposits can only be used to bet. Winnings go to your withdrawal balance, the only balance you can withdraw from. 18+ — bet responsibly.</div>
  `, "home");

  timer(async () => {
    try {
      const d = await api("/matches/live");
      const strip = $(".live-strip");
      if (strip && d.matches?.length) strip.innerHTML = d.matches.slice(0, 8).map(liveMini).join("");
    } catch {}
  }, 10000);
}

function planCard(p) {
  const max = p.max_matches >= 999 ? "Unlimited" : p.max_matches;
  return `<div class="plan-card">
    <div class="row between" style="align-items:flex-start">
      <div><h3>${esc(p.name)}</h3><div class="tiny dim" style="margin-top:2px">All selected clubs to WIN or all to LOSE</div></div>
      <div class="rate">${p.rate_percent}%<small>/match</small></div>
    </div>
    <div class="desc">${esc(p.description)}</div>
    <div class="plan-stats"><span>Min ${p.min_matches}</span><span>Max ${max}</span><span>Capital × ${p.rate_percent}% × matches</span></div>
    <a class="btn block" href="#/bet/${p.id}">Bet on this plan ${icon("arrow", "sm")}</a>
  </div>`;
}

function liveMini(m) {
  return `<a class="live-mini" href="#/watch?fixture=${m.id}">
    <div class="lg"><span>${esc(m.league)}</span><span class="red b">${m.minute ? m.minute + "'" : m.status}</span></div>
    <div class="tm"><span>${esc(m.home.name)}</span><span class="score">${m.home_goals ?? 0}</span></div>
    <div class="tm"><span>${esc(m.away.name)}</span><span class="score">${m.away_goals ?? 0}</span></div>
  </a>`;
}

function maybeAskPush() {
  if (!("Notification" in window) || !S.config?.vapid_public_key) return;
  if (localStorage.getItem("gc_push_asked") === "1") return;
  if (Notification.permission === "default") {
    setTimeout(() => {
      modal(`<div class="modal-head"><h3>Stay on top of every goal</h3><button data-close>${icon("x")}</button></div>
        <p class="small muted">Allow GoalCron to send notifications for bet progress, match start/end, deposits and support replies — even when the app is closed.</p>
        <div class="row" style="margin-top:14px"><button class="btn block" id="allow-push">Allow notifications</button></div>
        <button class="btn ghost block" style="margin-top:8px" data-close>Later</button>`, { dismiss: false });
      $("#allow-push").addEventListener("click", async () => { await enablePush(true); $("#modal-root").innerHTML = ""; });
    }, 1200);
  }
  localStorage.setItem("gc_push_asked", "1");
}

async function registerSW() {
  try { if ("serviceWorker" in navigator) await navigator.serviceWorker.register("/sw.js"); } catch {}
}
function b64ToU8(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
async function enablePush(fromPrompt = false) {
  try {
    if (!("Notification" in window)) { if (fromPrompt) toast("This browser does not support notifications", "error"); return false; }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { if (fromPrompt) toast("Notifications were not allowed", "warn"); return false; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(S.config.vapid_public_key) });
    }
    await api("/push/subscribe", { method: "POST", body: { subscription: sub.toJSON() } });
    if (fromPrompt) toast("Push notifications enabled ✅");
    return true;
  } catch (e) {
    if (fromPrompt) toast("Could not enable push: " + e.message, "error");
    return false;
  }
}

/* ------------------------------- MATCHES + BETTING ------------------------------- */

const CATEGORIES = [
  ["all", "All Leagues"], ["clubs", "Clubs"], ["world", "World Cup"], ["brazilian", "Brazilian"],
  ["european", "European"], ["premier", "Premier League"], ["international", "International"],
];

async function ensurePlans() {
  if (!S.plans.length) {
    try { S.plans = (await api("/plans")).plans; } catch {}
  }
  return S.plans;
}

function findPlan(id) { return S.plans.find((p) => p.id === id); }

async function renderMatches(planId) {
  await ensurePlans();
  if (planId) {
    const plan = findPlan(planId);
    if (!plan) { toast("Plan not found", "error"); location.hash = "#/home"; return; }
    if (!S.slip || S.slip.planId !== planId) S.slip = { planId, selections: {} };
  }
  S.filters = { category: "all", search: "", status: "" };
  mount(`
    ${planId ? `<div class="card tight glow" id="plan-bar"></div>` : `<div class="row between" style="margin-bottom:10px"><div><h2 style="margin:0;font-size:19px">Matches</h2><div class="tiny dim">All competitions · Africa/Lagos time</div></div><div class="row" style="gap:6px"><a class="btn sm ghost" href="#/home">Plans</a><a class="btn sm" href="#/virtual">Virtual</a></div></div>`}
    <div class="card tight" style="margin:10px 0">
      <div class="row" style="gap:8px;margin-bottom:9px">
        <div style="position:relative;flex:1">
          <input class="input" id="m-search" placeholder="Search team or league…" style="padding-left:34px" />
          <span style="position:absolute;left:11px;top:11px;color:var(--dim);width:16px">${icon("search")}</span>
        </div>
        <button class="icon-btn" id="m-refresh" title="Refresh">${icon("refresh")}</button>
      </div>
      <div class="chips" id="m-chips">
        ${CATEGORIES.map(([id, label]) => `<button class="chip ${id === "all" ? "active" : ""}" data-cat="${id}">${label}</button>`).join("")}
      </div>
    </div>
    <div class="row between" style="margin-bottom:8px">
      <div><div class="tiny muted" id="m-count">Loading matches…</div><div class="tiny dim" style="margin-top:2px">Live scores by ESPN · betting settled by API-Football</div></div>
      <div class="segment" style="width:auto" id="m-status">
        <button class="active" data-st="">All</button><button data-st="live">Live</button><button data-st="upcoming">Upcoming</button>
      </div>
    </div>
    <div id="m-notice"></div>
    <div id="match-list"><div class="card"><div class="skel" style="height:16px;width:40%;margin-bottom:10px"></div><div class="skel" style="height:44px"></div></div></div>
    <div style="height:${planId ? 96 : 12}px"></div>
    <div id="slip-root"></div>
  `, "matches");
  if (planId) renderPlanBar();
  renderSlip();
  await loadMatches(true);

  $("#m-search").addEventListener("input", debounce((e) => { S.filters.search = e.target.value; loadMatches(true); }, 350));
  $$("#m-chips .chip").forEach((b) => b.addEventListener("click", () => {
    $$("#m-chips .chip").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); S.filters.category = b.dataset.cat; loadMatches(true);
  }));
  $$("#m-status button").forEach((b) => b.addEventListener("click", () => {
    $$("#m-status button").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); S.filters.status = b.dataset.st; loadMatches(true);
  }));
  $("#m-refresh").addEventListener("click", () => loadMatches(true));
  document.addEventListener("click", matchClickHandler);
  timer(() => { loadMatches(false); }, 10000);
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

function renderPlanBar() {
  const plan = findPlan(S.slip?.planId);
  if (!plan) return;
  const n = Object.keys(S.slip?.selections || {}).length;
  const max = plan.max_matches >= 999 ? "∞" : plan.max_matches;
  $("#plan-bar").innerHTML = `<div class="row between">
    <div><div class="row" style="gap:6px"><b>${esc(plan.name)}</b><span class="pill">${plan.rate_percent}% / match</span></div>
    <div class="tiny dim" style="margin-top:3px">Min ${plan.min_matches} · Max ${max} matches</div></div>
    <div style="text-align:right"><b class="green" style="font-size:16px">${n}</b><div class="tiny dim">selected</div></div>
  </div>`;
}

async function loadMatches(showLoader) {
  const sig = qs(S.filters);
  if (!showLoader && S.matchesAt && Date.now() - S.matchesAt < 6000) return;
  try {
    const d = await api("/matches?" + sig);
    S.matchesCache = d.matches || [];
    S.matchesAt = Date.now();
    renderMatchList(d);
  } catch (e) {
    if (showLoader) $("#match-list").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`;
  }
}

function renderMatchList(d) {
  const list = d.matches || [];
  const count = $("#m-count");
  if (count) count.textContent = `Showing ${list.length} matches from ${d.leagues_count || 9} leagues${d.betting_available !== undefined ? ` · ${d.betting_available} open for betting` : ""}${d.source === "api" ? " · API fallback" : ""}`;
  const notice = $("#m-notice");
  if (notice) notice.innerHTML = d.message ? `<div class="notice" style="margin-bottom:9px">${esc(d.message)}</div>` : "";
  const root = $("#match-list");
  if (!root) return;
  if (!list.length) {
    root.innerHTML = `<div class="card empty"><div class="ico">⚽</div><b>No matches found</b><div class="small">Try another category or clear the search.</div></div>`;
    return;
  }
  const groups = new Map();
  for (const m of list) {
    if (!groups.has(m.league_id)) groups.set(m.league_id, { league: m.league, country: m.country, matches: [] });
    groups.get(m.league_id).matches.push(m);
  }
  root.innerHTML = [...groups.entries()].map(([lid, g]) => `
    <div class="league-block">
      <div class="league-head"><div class="flag">${esc((g.country || "").slice(0, 2).toUpperCase())}</div><b>${esc(g.league)}</b><span>${esc(g.country)}</span><span style="margin-left:auto" class="tiny dim">${g.matches.length}</span></div>
      ${g.matches.map(matchCard).join("")}
    </div>`).join("");
}

function matchCard(m) {
  const plan = S.slip ? findPlan(S.slip.planId) : null;
  const betKey = m.betting === false ? null : (m.bet_fixture_id || m.id);
  const sel = betKey ? S.slip?.selections?.[betKey] : null;
  const started = m.live || m.finished || m.cancelled || (m.kickoff && m.kickoff < Date.now() / 1000 - 60);
  const canBet = !!plan && !!betKey && !started;
  const statusPill = m.live ? `<span class="pill live"><span class="dot"></span>${m.minute ? m.minute + "'" : m.status}</span>`
    : m.finished ? `<span class="pill">Full time</span>`
    : m.cancelled ? `<span class="pill">${esc(m.status)}</span>`
    : `<span class="pill">${esc(m.status === "NS" ? "Upcoming" : m.status)}</span>`;
  return `<div class="match" data-mid="${m.id}">
    <div class="match-top"><span class="match-time">${m.live ? "LIVE NOW" : dateStr(m.kickoff)}</span>${statusPill}</div>
    <div class="teams">
      <div>
        <div class="team"><img src="${esc(m.home.logo)}" alt="" onerror="this.style.visibility='hidden'" /><span class="tn">${esc(m.home.name)}</span></div>
        <div class="team"><img src="${esc(m.away.logo)}" alt="" onerror="this.style.visibility='hidden'" /><span class="tn">${esc(m.away.name)}</span></div>
      </div>
      <div style="text-align:right">
        ${m.live || m.finished ? `<div class="scorebox"><span>${m.home_goals ?? 0}</span><span class="sep">:</span><span>${m.away_goals ?? 0}</span></div>` : `<div class="tiny dim">${timeStr(m.kickoff)}</div>`}
        ${m.live ? `<div class="minute">${m.minute ? m.minute + "'" : "LIVE"}</div>` : ""}
      </div>
    </div>
    ${m.venue ? `<div class="venue">${esc(m.venue)}${m.city ? " · " + esc(m.city) : ""}</div>` : ""}
    ${plan ? (betKey ? `<div class="pred-row">
      <button class="pred win ${sel?.prediction === "WIN" ? "sel" : ""}" data-pick="WIN" data-id="${betKey}" data-mid="${m.id}" ${canBet ? "" : "disabled"}>${esc(m.home.name.split(" ")[0])} WIN</button>
      <button class="pred loss ${sel?.prediction === "LOSS" ? "sel" : ""}" data-pick="LOSS" data-id="${betKey}" data-mid="${m.id}" ${canBet ? "" : "disabled"}>${esc(m.home.name.split(" ")[0])} LOSS</button>
    </div>` : `<div class="tiny dim" style="margin-top:9px">Preview only — betting is not open on this fixture yet.</div>`) : `<div class="pred-row"><a class="pred" style="text-align:center;display:block" href="#/home">Choose a plan to bet →</a></div>`}
  </div>`;
}

function matchClickHandler(e) {
  const btn = e.target.closest("[data-pick]");
  if (!btn || btn.disabled) return;
  e.preventDefault();
  const id = Number(btn.dataset.id);
  const mid = Number(btn.dataset.mid || btn.dataset.id);
  const m = S.matchesCache.find((x) => Number(x.id) === mid);
  const plan = findPlan(S.slip?.planId);
  if (!m || !plan) return;
  const cur = S.slip.selections[id];
  if (cur && cur.prediction === btn.dataset.pick) delete S.slip.selections[id];
  else {
    const n = Object.keys(S.slip.selections).length;
    if (!cur && plan.max_matches < 999 && n >= plan.max_matches) {
      toast(`This plan allows maximum ${plan.max_matches} matches.`, "error"); return;
    }
    S.slip.selections[id] = { match: { id, home: m.home, away: m.away, league: m.league, kickoff: m.kickoff }, prediction: btn.dataset.pick };
  }
  saveSlip();
  document.querySelectorAll(`.match[data-mid="${mid}"] .pred`).forEach((b) => {
    b.classList.toggle("sel", !!S.slip.selections[id] && b.dataset.pick === S.slip.selections[id].prediction);
  });
  renderPlanBar(); renderSlip();
}

function slipProfit() {
  const plan = findPlan(S.slip?.planId);
  const n = Object.keys(S.slip?.selections || {}).length;
  return { plan, n, profit: plan ? Math.round((Number($("#slip-capital")?.value || 0) * 100) * plan.rate_percent / 100) * n : 0 };
}

function renderSlip() {
  const root = $("#slip-root");
  if (!root || !S.slip) return;
  const plan = findPlan(S.slip.planId);
  if (!plan) return;
  const sels = Object.values(S.slip.selections || {});
  const n = sels.length;
  const max = plan.max_matches >= 999 ? Infinity : plan.max_matches;
  const pct = Math.min(100, Math.round((n / plan.min_matches) * 100));
  const ok = n >= plan.min_matches && n <= max;
  root.innerHTML = `<div class="slip"><div class="slip-inner">
    <div class="slip-head" id="slip-toggle">
      <div class="ic">${n}/${plan.min_matches}</div>
      <div style="flex:1;min-width:0">
        <div class="row between"><b style="font-size:12.5px">${esc(plan.name)} bet slip</b><span class="tiny ${ok ? "green" : "amber"}">${ok ? "Ready" : `Need ${Math.max(0, plan.min_matches - n)} more`}</span></div>
        <div class="tiny dim">${n} selected · min ${plan.min_matches}${max !== Infinity ? " · max " + max : ""}</div>
      </div>
      <span style="color:var(--dim);transform:rotate(${S.slipOpen ? "90" : "-90"}deg);transition:.2s">${icon("chev")}</span>
    </div>
    <div class="slip-progress"><span style="width:${pct}%"></span></div>
    <div class="slip-body ${S.slipOpen ? "" : "hidden"}" id="slip-body">
      ${n ? sels.map((s) => `<div class="slip-match">
        <span class="pill ${s.prediction === "WIN" ? "won" : "lost"}">${s.prediction}</span>
        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.match.home.name)} <span class="dim">v</span> ${esc(s.match.away.name)}</span>
        <button class="x" data-remove="${s.match.id}">${icon("x")}</button>
      </div>`).join("") : `<div class="empty" style="padding:18px"><b>No matches selected</b><span class="small">Tap WIN or LOSS on any upcoming match.</span></div>`}
      <div class="divider"></div>
      <button class="btn block" id="open-place" ${ok ? "" : "disabled"}>${ok ? "Continue to stake" : `Select ${Math.max(0, plan.min_matches - n)} more match(es)`}</button>
    </div>
  </div></div>`;
  $("#slip-toggle")?.addEventListener("click", () => { S.slipOpen = !S.slipOpen; renderSlip(); });
  root.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => {
    delete S.slip.selections[Number(b.dataset.remove)]; saveSlip(); renderSlip(); renderPlanBar(); renderMatchList({ matches: S.matchesCache, leagues_count: 9 });
  }));
  $("#open-place")?.addEventListener("click", openPlaceModal);
}

function openPlaceModal() {
  const plan = findPlan(S.slip.planId);
  const sels = Object.values(S.slip.selections);
  const n = sels.length;
  if (n < plan.min_matches) { toast(`This plan needs minimum ${plan.min_matches} matches. You have selected ${n}.`, "error"); return; }
  const dep = S.user.deposit_balance, wd = S.user.withdrawal_balance;
  modal(`<div class="modal-head"><h3>Place ${esc(plan.name)}</h3><button data-close>${icon("x")}</button></div>
    <div class="card tight" style="margin-bottom:12px">
      <div class="row between"><span class="small muted">Selections</span><b>${n} matches</b></div>
      <div class="row between" style="margin-top:6px"><span class="small muted">Rate</span><b class="green">${plan.rate_percent}% per match</b></div>
    </div>
    <div class="field"><label class="label">Capital (stake)</label><input class="input" id="cap" type="number" min="1" step="0.01" placeholder="0.00" inputmode="decimal" /></div>
    <div class="field"><label class="label">Pay from</label>
      <div class="methods">
        <button class="method active" data-pay="deposit"><b>Deposit balance</b><span>${money(dep)} available</span></button>
        <button class="method" data-pay="withdrawal"><b>Withdrawal balance</b><span>${money(wd)} available</span></button>
      </div>
      <input type="hidden" id="payfrom" value="deposit" />
    </div>
    <div class="card tight" style="margin-bottom:12px">
      <div class="row between small"><span class="muted">Expected profit</span><b class="green" id="sum-profit">$0.00</b></div>
      <div class="row between small" style="margin-top:6px"><span class="muted">Expected payout</span><b id="sum-payout">$0.00</b></div>
      <div class="tiny dim" style="margin-top:7px">Profit = Capital × ${plan.rate_percent}% × ${n} matches. Payout goes to your withdrawal balance.</div>
    </div>
    <div id="place-err"></div>
    <button class="btn block" id="place-btn">Place bet</button>
    <div class="tiny dim" style="text-align:center;margin-top:8px">By placing, your stake is deducted immediately.</div>
  `);
  const upd = () => {
    const c = Math.round(Number($("#cap").value || 0) * 100);
    const profit = Math.round(c * plan.rate_percent / 100) * n;
    $("#sum-profit").textContent = money(profit);
    $("#sum-payout").textContent = money(c + profit);
  };
  $("#cap").addEventListener("input", upd);
  $$(".method[data-pay]").forEach((b) => b.addEventListener("click", () => {
    $$(".method[data-pay]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); $("#payfrom").value = b.dataset.pay;
  }));
  $("#place-btn").addEventListener("click", async () => {
    const capital = Math.round(Number($("#cap").value || 0) * 100);
    const pay_from = $("#payfrom").value;
    const err = (m) => { $("#place-err").innerHTML = `<div class="err" style="margin-bottom:9px">${esc(m)}</div>`; };
    const avail = pay_from === "deposit" ? S.user.deposit_balance : S.user.withdrawal_balance;
    if (!capital || capital <= 0) return err("Enter your capital.");
    if (capital > avail) return err(`Insufficient ${pay_from} balance. Available ${money(avail)}.`);
    const btn = $("#place-btn"); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Placing bet…';
    try {
      const d = await api("/bets/place", {
        method: "POST",
        body: { plan_id: plan.id, capital, pay_from, selections: Object.values(S.slip.selections).map((s) => ({ fixture_id: s.match.id, prediction: s.prediction })) },
      });
      S.slip = null; saveSlip();
      $("#modal-root").innerHTML = "";
      await refreshMe();
      toast(`Bet placed · potential payout ${money(d.bet.expected_payout)}`);
      location.hash = "#/my-bets"; render();
    } catch (e) {
      btn.disabled = false; btn.textContent = "Place bet"; err(e.message);
    }
  });
}

/* ------------------------------- MY BETS ------------------------------- */

const BET_TABS = [["ALL", "All"], ["ACTIVE", "Active"], ["WON", "Won"], ["LOST", "Lost"], ["REFUNDED", "Refunded"]];
let betTab = "ALL";

async function renderMyBets() {
  await refreshMe();
  mount(`<div class="row between" style="margin-bottom:12px"><div><h2 style="margin:0;font-size:19px">My Bets</h2><div class="tiny dim">Live status updates every 10s</div></div><button class="btn sm ghost" id="bets-refresh">${icon("refresh")} Refresh</button></div>
    <div class="segment" id="bet-tabs" style="margin-bottom:12px">
      ${BET_TABS.map(([id, l]) => `<button class="${betTab === id ? "active" : ""}" data-tab="${id}">${l}</button>`).join("")}
    </div>
    <div id="bets-list"><div class="card"><div class="skel" style="height:70px"></div></div></div>
  `, "my-bets");
  const load = async () => {
    try {
      const d = await api("/bets/my?status=" + betTab);
      S.bets = d.bets;
      renderBets(d.bets);
    } catch (e) { $("#bets-list").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
  };
  $$("#bet-tabs button").forEach((b) => b.addEventListener("click", () => {
    betTab = b.dataset.tab;
    $$("#bet-tabs button").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); load();
  }));
  $("#bets-refresh").addEventListener("click", load);
  await load();
  timer(load, 10000);
}

function renderBets(list) {
  const root = $("#bets-list");
  if (!list.length) {
    root.innerHTML = `<div class="card empty"><div class="ico">🎟️</div><b>No bets here yet</b><div class="small">Pick a plan on Home to place your first bet.</div><a class="btn sm" style="margin-top:12px" href="#/home">View plans</a></div>`;
    return;
  }
  root.innerHTML = list.map((b) => {
    const pill = { ACTIVE: "active", WON: "won", LOST: "lost", REFUNDED: "pending" }[b.status] || "";
    const liveCount = b.selections.filter((s) => s.live).length;
    return `<div class="bet-card">
      <div class="bet-head">
        <div><div class="row" style="gap:6px"><b style="font-size:13.5px">${esc(b.plan_name)}</b><span class="pill ${pill}">${b.status}</span>${b.kind === "virtual" ? `<span class="pill">VIRTUAL</span>` : ""}</div>
        <div class="bet-meta">#${b.id.slice(-8).toUpperCase()} · ${dateStr(b.created_at)} · paid from ${b.pay_from}</div></div>
        <div style="text-align:right"><div class="tiny dim">${b.selections_count} matches</div>${liveCount ? `<span class="pill live"><span class="dot"></span>${liveCount} live</span>` : ""}</div>
      </div>
      <div class="bet-grid">
        <div><span>Capital</span><b>${money(b.capital)}</b></div>
        <div><span>${b.status === "WON" ? "Profit" : "Exp. profit"}</span><b class="green">${money(b.status === "WON" ? b.paid_profit : b.expected_profit)}</b></div>
        <div><span>${b.status === "WON" ? "Payout" : "Exp. payout"}</span><b class="lime">${money(b.status === "WON" ? b.payout : b.expected_payout)}</b></div>
      </div>
      <div>${b.selections.map((s) => `<div class="sel-row">
        <span class="pill ${s.prediction === "WIN" ? "won" : "lost"}">${s.prediction}</span>
        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.home)} <span class="dim">v</span> ${esc(s.away)}</span>
        <span class="dim" style="font-size:10px">${s.live ? `<b class="red">${s.home_goals ?? 0}-${s.away_goals ?? 0}</b>` : s.finished ? `${s.home_goals ?? 0}-${s.away_goals ?? 0}` : timeStr(s.kickoff)}</span>
        <span class="st ${(s.outcome || "").toLowerCase()}">${s.outcome === "CORRECT" ? "✓" : s.outcome === "WRONG" ? "✗" : s.outcome === "VOID" ? "VOID" : s.status}</span>
      </div>`).join("")}</div>
      ${b.result_note ? `<div class="tiny dim" style="margin-top:8px">${esc(b.result_note)}</div>` : ""}
      <div class="row" style="gap:7px;margin-top:10px">
        ${b.kind === "virtual"
          ? `<a class="btn sm ghost" href="#/virtual">Open Virtual</a><span class="tiny dim" style="margin-left:auto">Virtual rounds settle every 3 minutes</span>`
          : `<a class="btn sm ${b.status === "ACTIVE" ? "" : "ghost"}" href="#/watch?bet=${b.id}">${b.status === "ACTIVE" ? "Watch Live" : "Match centre"}</a>
             ${b.status === "ACTIVE" ? `<span class="tiny dim" style="margin-left:auto">Settles automatically at full time</span>` : ""}`}
      </div>
    </div>`;
  }).join("");
}

/* ------------------------------- WALLET ------------------------------- */

let walletTab = "deposit";

async function renderWallet() {
  await refreshMe();
  const q = new URLSearchParams((location.hash.split("?")[1] || ""));
  walletTab = q.get("tab") || walletTab;
  let tx = [], deposits = [], withdrawals = [];
  try { [tx, deposits, withdrawals] = await Promise.all([api("/wallet/transactions"), api("/wallet/deposits"), api("/wallet/withdrawals")]); } catch {}
  const u = S.user;
  mount(`
    <div class="hero" style="padding:16px">
      <div class="tiny dim b" style="letter-spacing:1px">TOTAL BALANCE</div>
      <div class="balance-total"><b>${money(u.deposit_balance + u.withdrawal_balance)}</b><small>USD</small></div>
      <div class="bal-split">
        <div class="bal-box"><span>Deposit balance</span><b class="green">${money(u.deposit_balance)}</b></div>
        <div class="bal-box"><span>Withdrawal balance</span><b class="lime">${money(u.withdrawal_balance)}</b></div>
      </div>
    </div>
    <div class="segment" style="margin:14px 0" id="w-tabs">
      <button class="${walletTab === "deposit" ? "active" : ""}" data-tab="deposit">Deposit</button>
      <button class="${walletTab === "withdraw" ? "active" : ""}" data-tab="withdraw">Withdraw</button>
      <button class="${walletTab === "history" ? "active" : ""}" data-tab="history">Transactions</button>
    </div>
    <div id="w-panel"></div>
  `, "wallet");
  $$("#w-tabs button").forEach((b) => b.addEventListener("click", () => {
    walletTab = b.dataset.tab;
    $$("#w-tabs button").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); renderWalletPanel(deposits, withdrawals, tx);
  }));
  renderWalletPanel(deposits, withdrawals, tx);
}

function renderWalletPanel(deposits, withdrawals, tx) {
  const u = S.user;
  const root = $("#w-panel");
  if (walletTab === "deposit") {
    const cfg = S.config || {};
    const methods = (cfg.deposit_methods || []).filter((m) => m.address);
    const fallback = cfg.deposit_address ? [{ id: "", name: cfg.deposit_network || "Crypto", network: cfg.deposit_network || "Crypto", address: cfg.deposit_address, details: "" }] : [];
    const list = methods.length ? methods : fallback;
    const pending = (deposits.deposits || []).filter((d) => d.status === "PENDING");
    const first = list[0];
    root.innerHTML = `<div class="card">
      <div class="row between"><b>Fund your deposit balance</b><span class="pill">${list.length} method${list.length === 1 ? "" : "s"}</span></div>
      <p class="small muted" style="margin:7px 0 12px">Send crypto using one of the payment methods below, then submit the transaction hash. Your deposit balance is the only balance you can bet from — it can never be withdrawn.</p>
      ${first ? `
      <div class="field"><label class="label">Payment method</label><select class="input" id="dep-method">${list.map((m) => `<option value="${esc(m.id)}" data-address="${esc(m.address)}" data-details="${esc(m.details || "")}">${esc(m.name)} · ${esc(m.network)}</option>`).join("")}</select></div>
      <div class="label">Deposit address</div><div class="addr" id="dep-addr">${esc(first.address)}</div>
      <div class="tiny dim" id="dep-details" style="margin-top:5px">${esc(first.details || "")}</div>
      <button class="btn ghost sm" style="margin-top:7px" id="copy-addr">${icon("copy")} Copy address</button>` : `<div class="notice">No deposit payment method is configured yet. Please contact support.</div>`}
      <div class="divider"></div>
      <div id="dep-err"></div>
      <form id="dep-form">
        <div class="field"><label class="label">Amount sent (USD)</label><input class="input" name="amount" type="number" step="0.01" min="${(cfg.min_deposit || 1000) / 100}" placeholder="${money(cfg.min_deposit || 1000)} minimum" required /></div>
        <div class="field"><label class="label">Transaction hash / reference</label><input class="input" name="tx_hash" placeholder="Paste the blockchain transaction hash" required /></div>
        <button class="btn block" ${first ? "" : "disabled"}>Submit deposit</button>
      </form>
      <div class="hint">Minimum deposit ${money(cfg.min_deposit || 1000)}. Deposits are credited after admin confirmation.</div>
    </div>
    ${pending.length ? `<div class="section-title"><h2>Pending deposits</h2></div>${pending.map((d) => `<div class="card tight"><div class="row between"><div><b class="small">${money(d.amount)}</b><div class="tiny dim">${esc(d.network || "")} · ${dateStr(d.created_at)}</div></div><span class="pill pending">PENDING</span></div></div>`).join("")}` : ""}`;
    $("#copy-addr")?.addEventListener("click", () => copyText($("#dep-addr").textContent));
    $("#dep-method")?.addEventListener("change", (e) => {
      const o = e.target.selectedOptions[0];
      $("#dep-addr").textContent = o.dataset.address || "";
      $("#dep-details").textContent = o.dataset.details || "";
    });
    $("#dep-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const btn = e.target.querySelector("button[type=submit]") || e.target.querySelector("button");
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Submitting…';
      try {
        const d = await api("/wallet/deposit", { method: "POST", body: { amount: Math.round(Number(f.get("amount")) * 100), method_id: $("#dep-method")?.value || undefined, tx_hash: f.get("tx_hash") } });
        toast(d.message); renderWallet();
      } catch (ex) {
        btn.disabled = false; btn.textContent = "Submit deposit";
        $("#dep-err").innerHTML = `<div class="err" style="margin-bottom:10px">${esc(ex.message)}</div>`;
      }
    });
  } else if (walletTab === "withdraw") {
    const pending = (withdrawals.withdrawals || []).filter((w) => w.status === "PENDING");
    root.innerHTML = `<div class="card">
      <div class="row between"><b>Withdraw winnings</b><span class="pill">${money(u.withdrawal_balance)} available</span></div>
      <div class="notice" style="margin:9px 0 12px">Only your <b>withdrawal balance</b> can be withdrawn. Your deposit balance is for betting only and can never be withdrawn or transferred.</div>
      ${u.withdrawal_address ? `<div class="card tight" style="margin-bottom:12px"><div class="tiny dim">Saved method</div><div class="row between" style="margin-top:3px"><b class="small">${esc(u.withdrawal_network)}</b><a class="tiny green" href="#/profile">Edit</a></div><div class="addr" style="margin-top:6px">${esc(u.withdrawal_address)}</div></div>`
      : `<div class="notice" style="margin-bottom:12px">Add your crypto withdrawal method in Profile before withdrawing. <a class="green b" href="#/profile">Add now →</a></div>`}
      ${u.has_withdrawal_pin ? "" : `<div class="notice" style="margin-bottom:12px">Set your withdrawal PIN in Profile before withdrawing. <a class="green b" href="#/profile">Set PIN →</a></div>`}
      <div id="wd-err"></div>
      <form id="wd-form">
        <div class="field"><label class="label">Amount (USD)</label><input class="input" name="amount" type="number" step="0.01" min="${(S.config?.min_withdrawal || 1000) / 100}" placeholder="${money(S.config?.min_withdrawal || 1000)} minimum" required /></div>
        <div class="field"><label class="label">Withdrawal PIN</label><input class="input pin-input" name="pin" inputmode="numeric" maxlength="6" placeholder="••••" required /></div>
        <div class="field"><label class="label">Send to</label><input class="input" value="${esc(u.withdrawal_network || "No method saved")} · ${esc((u.withdrawal_address || "").slice(0, 14))}${u.withdrawal_address ? "…" : ""}" disabled /></div>
        <button class="btn block" ${u.withdrawal_address && u.has_withdrawal_pin ? "" : "disabled"}>Request withdrawal</button>
      </form>
      <div class="hint">Minimum withdrawal ${money(S.config?.min_withdrawal || 1000)}. Requests are reviewed by an admin; approved payouts are marked Paid.</div>
    </div>
    ${pending.length ? `<div class="section-title"><h2>Pending withdrawals</h2></div>${pending.map((w) => `<div class="card tight"><div class="row between"><div><b class="small">${money(w.amount)}</b><div class="tiny dim">${esc(w.network)} · ${dateStr(w.created_at)}</div></div><span class="pill pending">PENDING</span></div></div>`).join("")}` : ""}`;
    $("#wd-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const amount = Math.round(Number(fd.get("amount")) * 100);
      const pin = String(fd.get("pin") || "");
      const btn = e.target.querySelector("button");
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Requesting…';
      try {
        const d = await api("/wallet/withdraw", { method: "POST", body: { amount, pin } });
        toast(d.message); renderWallet();
      } catch (ex) {
        btn.disabled = false; btn.textContent = "Request withdrawal";
        $("#wd-err").innerHTML = `<div class="err" style="margin-bottom:10px">${esc(ex.message)}</div>`;
      }
    });
  } else {
    const all = tx.transactions || [];
    const labels = { DEPOSIT_REQUEST: ["⬇️", "Deposit"], WITHDRAWAL_REQUEST: ["⬆️", "Withdrawal"], BET_PLACED: ["🎟️", "Bet placed"], BET_WON: ["🏆", "Bet won"], BET_LOST: ["❌", "Bet lost"], BET_REFUND: ["↩️", "Bet refunded"], REFERRAL_BONUS: ["🎁", "Referral bonus"], ADMIN_ADJUSTMENT: ["⚙️", "Adjustment"] };
    root.innerHTML = `<div class="card">${all.length ? all.map((t) => {
      const [ic, label] = labels[t.type] || ["•", t.type];
      return `<div class="tx-row"><div class="tx-ico">${ic}</div><div style="min-width:0"><div class="small b">${label}</div><div class="tiny dim">${dateStr(t.created_at)} · ${esc(t.balance_type || "")} ${t.status !== "COMPLETED" ? "· " + t.status : ""}</div></div><div class="amt ${t.amount >= 0 ? "green" : "red"}">${t.amount >= 0 ? "+" : ""}${money(t.amount)}</div></div>`;
    }).join("") : `<div class="empty"><div class="ico">📄</div><b>No transactions yet</b><div class="small">Your deposits, bets and winnings appear here.</div></div>`}</div>`;
  }
}

/* ------------------------------- SUPPORT CHAT ------------------------------- */

async function renderSupport() {
  await refreshMe();
  mount(`
    <div class="row between" style="margin-bottom:10px">
      <div><h2 style="margin:0;font-size:19px">Support</h2><div class="tiny dim" id="sup-status">Connecting…</div></div>
      <div class="pill" id="sup-online">…</div>
    </div>
    <div class="card" style="padding:12px">
      <div class="chat-wrap">
        <div class="chat-scroll" id="chat-scroll"><div class="empty"><div class="ico">💬</div><b>Starting your chat…</b></div></div>
        <div id="typing-row"></div>
        <div class="chat-input">
          <button class="icon-btn" id="attach" title="Attach image">${icon("image")}</button>
          <textarea id="chat-text" placeholder="Write a message…" rows="1"></textarea>
          <button class="btn" id="chat-send" style="padding:11px 14px">${icon("send")}</button>
        </div>
        <input type="file" id="chat-file" accept="image/*" class="hidden" />
      </div>
    </div>
    <div class="tiny dim" style="text-align:center;margin-top:9px">Replies also arrive by push and Telegram when linked. Average response time: a few minutes.</div>
  `, "support");
  let lastId = "";
  const load = async (force = false) => {
    try {
      const d = await api("/support/messages");
      const sig = (d.messages || []).map((m) => m.id).join(",") + (d.admin_typing ? "|t" : "");
      if (!force && sig === lastId) return;
      lastId = sig;
      S.support.messages = d.messages || [];
      const sc = $("#chat-scroll");
      const nearBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
      sc.innerHTML = S.support.messages.length ? S.support.messages.map((m) => chatBubble(m)).join("") : `<div class="empty"><div class="ico">👋</div><b>Welcome to GoalCron support</b><div class="small">Ask us about deposits, withdrawals, bets or your account. We're here to help.</div></div>`;
      $("#sup-online").className = "pill " + (d.admin_online ? "won" : "pending");
      $("#sup-online").innerHTML = d.admin_online ? '<span class="dot"></span> Agent online' : "Offline";
      $("#sup-status").textContent = d.admin_online ? "We usually reply within minutes" : (d.offline_note || "We will reply as soon as possible");
      $("#typing-row").innerHTML = d.admin_typing ? `<div class="typing"><i></i><i></i><i></i></div>` : "";
      if (force || nearBottom) sc.scrollTop = sc.scrollHeight;
      if ((d.ticket?.unread_user_count || 0) > 0) api("/support/read", { method: "POST" }).catch(() => {});
    } catch (e) {
      const sc = $("#chat-scroll");
      if (sc) sc.innerHTML = `<div class="err">${esc(e.message)}</div>`;
    }
  };
  const send = async () => {
    const text = $("#chat-text").value.trim();
    if (!text) return;
    $("#chat-text").value = "";
    try {
      await api("/support/messages", { method: "POST", body: { message: text } });
      await load(true);
    } catch (e) { toast(e.message, "error"); }
  };
  $("#chat-send").addEventListener("click", send);
  $("#chat-text").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
  $("#attach").addEventListener("click", () => $("#chat-file").click());
  $("#chat-file").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const dataUrl = await compressImage(f);
      await api("/support/messages", { method: "POST", body: { message: "", image_url: dataUrl } });
      await load(true);
    } catch (ex) { toast(ex.message, "error"); }
    e.target.value = "";
  });
  await load(true);
  if (window.__adminChatTimer) clearInterval(window.__adminChatTimer);
  window.__adminChatTimer = setInterval(() => load(false), 3000);
}

function chatBubble(m) {
  return `<div class="bubble ${m.sender_type === "user" ? "user" : "admin"}">
    ${m.image_url ? `<img src="${esc(m.image_url)}" alt="attachment" />` : ""}
    ${m.message ? esc(m.message).replace(/\n/g, "<br>") : ""}
    <span class="time">${timeStr(m.created_at)} ${m.sender_type === "user" ? (m.is_read ? "· Seen ✓✓" : "· Sent ✓") : ""}</span>
  </div>`;
}

function compressAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("Choose an image file"));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 320;
      let w = img.width, h = img.height;
      if (w > max || h > max) { const sc = Math.min(max / w, max / h); w = Math.round(w * sc); h = Math.round(h * sc); }
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.78));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read that image")); };
    img.src = url;
  });
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("Choose an image file"));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1000;
      let w = img.width, h = img.height;
      if (w > max || h > max) { const s = Math.min(max / w, max / h); w = Math.round(w * s); h = Math.round(h * s); }
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read that image")); };
    img.src = url;
  });
}

/* ------------------------------- PROFILE ------------------------------- */

async function renderProfile() {
  await refreshMe();
  const u = S.user;
  mount(`
    <div class="card glow" style="display:flex;gap:12px;align-items:center">
      <div class="avatar-edit"><div class="avatar lg">${u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="avatar" />` : initials(u.name)}</div><span class="cam" id="avatar-btn">✎</span></div>
      <input type="file" id="avatar-file" accept="image/*" class="hidden" />
      <div style="flex:1;min-width:0"><b style="font-size:16px">${esc(u.name)}</b><div class="small muted" style="overflow:hidden;text-overflow:ellipsis">${esc(u.email)}</div>
      <div class="tiny dim">${esc(u.country)} · joined ${dateStr(u.created_at)}</div></div>
      ${u.role === "admin" ? `<a class="btn xs" href="#/admin">Admin</a>` : ""}
    </div>

    <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:12px">
      <div class="card tight"><div class="tiny dim">Deposit balance</div><b class="green" style="font-size:17px">${money(u.deposit_balance)}</b><div class="tiny dim" style="margin-top:3px">For betting only</div></div>
      <div class="card tight"><div class="tiny dim">Withdrawal balance</div><b class="lime" style="font-size:17px">${money(u.withdrawal_balance)}</b><div class="tiny dim" style="margin-top:3px">Withdrawable winnings</div></div>
    </div>

    <div class="section-title"><h2>Referral</h2></div>
    <div class="card">
      <div class="row between"><div><div class="tiny dim">Your referral code</div><b style="font-size:18px;letter-spacing:2px" class="green">${esc(u.referral_code)}</b></div>
      <button class="btn sm ghost" id="copy-ref">${icon("copy")} Copy</button></div>
      <div class="hint">Share your code. When a friend signs up and verifies, you earn ${money(S.config?.referral_bonus || 0)} after they verify.</div>
    </div>

    <div class="section-title"><h2>Withdrawal method</h2><span class="tiny dim">Crypto only</span></div>
    <div class="card">
      <div id="wm-msg"></div>
      <form id="wm-form">
        <div class="field"><label class="label">Network</label><select class="input" name="network">${(S.config?.withdrawal_networks || []).map((n) => `<option ${u.withdrawal_network === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
        <div class="field"><label class="label">Wallet address</label><input class="input" name="address" value="${esc(u.withdrawal_address || "")}" placeholder="Paste your wallet address" required /></div>
        <button class="btn block sm">Save withdrawal method</button>
      </form>
      <div class="hint">Used for all withdrawals. You can edit it any time; always double-check the network and address.</div>
    </div>

    <div class="section-title"><h2>Withdrawal PIN</h2><span class="tiny dim">${u.has_withdrawal_pin ? "Set" : "Not set"}</span></div>
    <div class="card">
      <div id="pin-msg"></div>
      <form id="pin-form">
        <div class="field"><label class="label">Account password</label><input class="input" type="password" name="password" required /></div>
        <div class="field"><label class="label">${u.has_withdrawal_pin ? "New 4–6 digit PIN" : "Create 4–6 digit PIN"}</label><input class="input pin-input" name="pin" inputmode="numeric" maxlength="6" pattern="[0-9]{4,6}" required /></div>
        <button class="btn block sm">${u.has_withdrawal_pin ? "Change withdrawal PIN" : "Set withdrawal PIN"}</button>
      </form>
      <div class="hint">Required for every withdrawal. Never share this PIN.</div>
    </div>

    <div class="section-title"><h2>Reset password with a code</h2></div>
    <div class="card">
      <div id="rp-msg"></div>
      <div class="row" style="gap:7px;margin-bottom:10px">
        <select class="input" id="rp-method"><option value="email">Send code to email</option><option value="telegram">Send code to Telegram</option></select>
        <button class="btn sm ghost" id="rp-send">Send code</button>
      </div>
      <form id="rp-form">
        <div class="field"><label class="label">6-digit code</label><input class="input" name="code" inputmode="numeric" maxlength="6" required /></div>
        <div class="field"><label class="label">New password</label><input class="input" type="password" name="password" minlength="6" required /></div>
        <button class="btn block sm">Reset password</button>
      </form>
    </div>

    <div class="section-title"><h2>Notifications</h2></div>
    <div class="card">
      ${[
        ["bets", "Bet updates", u.notify?.bets],
        ["matches", "Match started / ended", u.notify?.matches],
        ["wallet", "Deposits & withdrawals", u.notify?.wallet],
        ["admin", "Support & admin messages", u.notify?.admin],
        ["announcements", "Announcements", u.notify?.announcements],
      ].map(([k, label, on]) => `<div class="row between" style="padding:9px 0;border-bottom:1px solid rgba(27,50,38,.5)"><span class="small">${label}</span><button class="toggle ${on ? "on" : ""}" data-notif="${k}" style="width:42px;height:24px;border-radius:20px;background:${on ? "var(--green)" : "#1a3023"};position:relative;transition:.2s"><i style="position:absolute;top:3px;left:${on ? "21px" : "3px"};width:18px;height:18px;border-radius:50%;background:${on ? "#04120a" : "#5d7a69"};transition:.2s"></i></button></div>`).join("")}
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn sm ghost" id="push-enable">Enable device push</button><button class="btn sm ghost" id="push-test">Test push</button></div>
      <div class="hint">${u.telegram_linked ? "✅ Telegram linked — notifications also arrive in Telegram." : "Link Telegram in the bot to receive alerts there too."}</div>
      <a class="btn sm dark block" style="margin-top:8px" target="_blank" rel="noopener" href="https://t.me/${esc((S.config?.telegram_username || "@Goalcron_info_bot").replace("@", ""))}">Open Telegram bot</a>
    </div>

    <div class="section-title"><h2>Account</h2></div>
    <div class="card">
      <form id="pw-form">
        <div class="field"><label class="label">Current password</label><input class="input" type="password" name="current_password" required /></div>
        <div class="field"><label class="label">New password</label><input class="input" type="password" name="new_password" minlength="6" required /></div>
        <button class="btn ghost block sm">Change password</button>
      </form>
      <div class="divider"></div>
      <div class="row between"><span class="small muted">Referral code</span><span class="small b">${esc(u.referral_code)}</span></div>
      <div class="row between" style="margin-top:8px"><span class="small muted">Verification</span><span class="small green b">${u.is_verified ? "Verified" : "Not verified"}</span></div>
      <div class="row between" style="margin-top:8px"><span class="small muted">Phone</span><span class="small">${esc(u.phone)}</span></div>
    </div>
    <button class="btn danger block" style="margin-top:16px" id="logout-btn">${icon("logout")} Log out</button>
    <div class="tiny dim" style="text-align:center;margin-top:14px">GoalCron v1.0 · Bet On Every Goal, Live.</div>
  `, "profile");
  $("#copy-ref").addEventListener("click", () => copyText(u.referral_code));
  $("#avatar-btn").addEventListener("click", () => $("#avatar-file").click());
  $("#avatar-file").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const img = await compressAvatar(f);
      const d = await api("/profile/avatar", { method: "POST", body: { image: img } });
      S.user = d.user; toast("Profile picture updated"); renderProfile();
    } catch (ex) { toast(ex.message, "error"); }
    e.target.value = "";
  });
  $("#pin-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await api("/profile/withdrawal-pin", { method: "POST", body: { password: f.get("password"), pin: f.get("pin") } });
      $("#pin-msg").innerHTML = `<div class="okbox" style="margin-bottom:9px">${esc(d.message)}</div>`;
      await refreshMe();
    } catch (ex) { $("#pin-msg").innerHTML = `<div class="err" style="margin-bottom:9px">${esc(ex.message)}</div>`; }
  });
  $("#rp-send").addEventListener("click", async () => {
    try {
      const d = await api("/profile/password-code", { method: "POST", body: { method: $("#rp-method").value } });
      $("#rp-msg").innerHTML = `<div class="okbox" style="margin-bottom:9px">${esc(d.message)}</div>`;
    } catch (ex) { $("#rp-msg").innerHTML = `<div class="err" style="margin-bottom:9px">${esc(ex.message)}</div>`; }
  });
  $("#rp-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await api("/profile/reset-password-code", { method: "POST", body: { code: f.get("code"), password: f.get("password") } });
      $("#rp-msg").innerHTML = `<div class="okbox" style="margin-bottom:9px">${esc(d.message)}</div>`;
      e.target.reset();
    } catch (ex) { $("#rp-msg").innerHTML = `<div class="err" style="margin-bottom:9px">${esc(ex.message)}</div>`; }
  });
  $("#logout-btn").addEventListener("click", () => logout());
  $("#push-enable").addEventListener("click", () => enablePush(true));
  $("#push-test").addEventListener("click", async () => {
    try { const d = await api("/push/test", { method: "POST" }); toast(d.sent ? "Test push sent" : "No device subscribed yet", d.sent ? "" : "warn"); } catch (e) { toast(e.message, "error"); }
  });
  $$("[data-notif]").forEach((b) => b.addEventListener("click", async () => {
    const k = b.dataset.notif;
    const next = !b.classList.contains("on");
    b.classList.toggle("on", next);
    b.style.background = next ? "var(--green)" : "#1a3023";
    b.querySelector("i").style.left = next ? "21px" : "3px";
    b.querySelector("i").style.background = next ? "#04120a" : "#5d7a69";
    try {
      const d = await api("/profile/notifications", { method: "POST", body: { [k]: next } });
      S.user = d.user;
    } catch (e) { toast(e.message, "error"); }
  }));
  $("#wm-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await api("/profile/withdrawal-method", { method: "POST", body: { network: f.get("network"), address: f.get("address") } });
      $("#wm-msg").innerHTML = `<div class="okbox" style="margin-bottom:10px">${esc(d.message)}</div>`;
      await refreshMe();
    } catch (ex) { $("#wm-msg").innerHTML = `<div class="err" style="margin-bottom:10px">${esc(ex.message)}</div>`; }
  });
  $("#pw-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await api("/profile/change-password", { method: "POST", body: { current_password: f.get("current_password"), new_password: f.get("new_password") } });
      toast(d.message); e.target.reset();
    } catch (ex) { toast(ex.message, "error"); }
  });
}

/* ------------------------------- NOTIFICATIONS ------------------------------- */

async function renderNotifications() {
  let d = { notifications: [] };
  try { d = await api("/profile/notifications"); } catch {}
  mount(`<div class="row between" style="margin-bottom:12px"><h2 style="margin:0;font-size:19px">Notifications</h2><button class="btn sm ghost" id="read-all">Mark all read</button></div>
    <div id="notif-list">${d.notifications.length ? d.notifications.map((n) => `<a class="card tight" href="${esc(n.url || "#/home")}" style="display:block;margin-bottom:9px;border-left:3px solid ${n.is_read ? "var(--line)" : "var(--green)"}" data-nid="${n.id}">
      <div class="row between"><b class="small">${esc(n.title)}</b><span class="tiny dim">${timeStr(n.created_at)}</span></div>
      <div class="small muted" style="margin-top:3px">${esc(n.body)}</div>
    </a>`).join("") : `<div class="card empty"><div class="ico">🔔</div><b>No notifications</b><div class="small">Bet progress, match alerts and account updates will appear here.</div></div>`}</div>`, "profile");
  $("#read-all").addEventListener("click", async () => { await api("/profile/notifications/read", { method: "POST" }); toast("All notifications marked read"); renderNotifications(); });
  $$("[data-nid]").forEach((a) => a.addEventListener("click", () => { api("/profile/notifications/read", { method: "POST", body: { id: a.dataset.nid } }).catch(() => {}); }));
}

/* ------------------------------- LIVE WATCH ------------------------------- */

async function renderWatch(params) {
  const betId = params.get("bet");
  const fixtureId = params.get("fixture");
  let activeBets = [];
  if (!betId && !fixtureId) {
    try { activeBets = (await api("/bets/my?status=ACTIVE")).bets || []; } catch {}
  }
  mount(`
    <div class="row between" style="margin-bottom:12px"><div><h2 style="margin:0;font-size:19px">Live Match Centre</h2><div class="tiny dim">Auto-refreshes every 10 seconds</div></div><a class="btn sm ghost" href="#/my-bets">My bets</a></div>
    <div id="watch-root">
      ${!betId && !fixtureId ? `<div class="card"><b>Select a plan to watch live</b><p class="small muted">Pick an active bet below to open its matches.</p>
        ${activeBets.length ? activeBets.map((b) => `<a class="card tight" href="#/watch?bet=${b.id}" style="display:block;margin-top:9px"><div class="row between"><div><b class="small">${esc(b.plan_name)}</b><div class="tiny dim">${b.selections_count} matches · ${money(b.capital)} stake</div></div><span class="pill active">${b.selections.filter((s) => s.live).length} live</span></div></a>`).join("") : `<div class="notice" style="margin-top:12px">You have no active bets. Place a bet first to watch your matches live.</div>`}
        <div class="divider"></div>
        <a class="btn block ghost" href="#/matches">Browse live matches</a>
      </div>` : `<div class="card"><div class="skel" style="height:160px"></div></div>`}
    </div>`, "my-bets");
  if (!betId && !fixtureId) return;

  let selected = fixtureId ? Number(fixtureId) : null;
  let matches = [];
  const load = async (first = false) => {
    try {
      if (betId) {
        const d = await api("/matches/live?bet_id=" + betId);
        matches = d.matches || [];
        if (!selected && matches.length) selected = matches.find((m) => m.live)?.id || matches[0].id;
      } else if (selected) {
        const d = await api("/matches/" + selected);
        matches = d.match ? [d.match] : [];
      }
      renderWatchBody();
    } catch (e) {
      if (first) $("#watch-root").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`;
    }
  };
  const renderWatchBody = () => {
    const m = matches.find((x) => x.id === selected) || matches[0];
    if (!m) {
      $("#watch-root").innerHTML = `<div class="card empty"><div class="ico">📺</div><b>No match data yet</b><div class="small">This match has not started or data is temporarily unavailable.</div></div>`;
      return;
    }
    const live = m.live;
    $("#watch-root").innerHTML = `
      ${betId && matches.length > 1 ? `<div class="chips" style="margin-bottom:10px">${matches.map((x) => `<button class="chip ${x.id === m.id ? "active" : ""}" data-watch="${x.id}">${esc(x.home.name.split(" ")[0])} v ${esc(x.away.name.split(" ")[0])}</button>`).join("")}</div>` : ""}
      <div class="card glow" style="padding:18px;text-align:center;background:radial-gradient(500px 200px at 50% 0,rgba(18,217,124,.16),#08140d)">
        <div class="row between"><span class="pill">${esc(m.league)}</span>${live ? `<span class="pill live"><span class="dot"></span>${m.minute ? m.minute + "'" : "LIVE"}</span>` : m.finished ? `<span class="pill">FULL TIME</span>` : `<span class="pill pending">${dateStr(m.kickoff)}</span>`}</div>
        <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;margin:22px 0 14px">
          <div><img src="${esc(m.home.logo)}" style="width:54px;height:54px;margin:0 auto 8px;object-fit:contain" onerror="this.style.visibility='hidden'" /><div class="b small">${esc(m.home.name)}</div></div>
          <div style="font-size:34px;font-weight:900;letter-spacing:-1px;font-variant-numeric:tabular-nums">${m.home_goals ?? 0}<span style="color:var(--dim);font-size:20px;margin:0 5px">:</span>${m.away_goals ?? 0}</div>
          <div><img src="${esc(m.away.logo)}" style="width:54px;height:54px;margin:0 auto 8px;object-fit:contain" onerror="this.style.visibility='hidden'" /><div class="b small">${esc(m.away.name)}</div></div>
        </div>
        <div class="tiny muted">${m.live ? "Live score updates automatically" : m.finished ? "This match has finished" : "Kick-off " + dateStr(m.kickoff)}</div>
        ${m.venue ? `<div class="tiny dim" style="margin-top:4px">${esc(m.venue)}${m.city ? " · " + esc(m.city) : ""}</div>` : ""}
      </div>
      <div class="card" style="margin-top:12px">
        <div class="row between"><b class="small">Live stream</b><span class="pill">Provider slot</span></div>
        <div style="margin-top:10px;border:1px dashed var(--line-2);border-radius:12px;padding:26px 14px;text-align:center;background:#07110b">
          <div style="width:40px;margin:0 auto 8px;color:var(--dim)">${icon("tv")}</div>
          <div class="small muted">Live Stream — connect your stream provider here</div>
          <div class="tiny dim" style="margin-top:4px">Score, minute and status above are live from API-Football.</div>
        </div>
      </div>
      ${betId ? `<div class="card" style="margin-top:12px"><b class="small">Your selections on this plan</b>${matches.map((x) => `<div class="sel-row"><span class="dim">${esc(x.home.name)} v ${esc(x.away.name)}</span><span class="st">${x.live ? `<b class="red">${x.home_goals ?? 0}-${x.away_goals ?? 0} ${x.minute ? x.minute + "'" : ""}</b>` : x.finished ? `${x.home_goals ?? 0}-${x.away_goals ?? 0} FT` : timeStr(x.kickoff)}</span></div>`).join("")}</div>` : ""}
      <div class="tiny dim" style="text-align:center;margin-top:10px">Last refresh ${new Date().toLocaleTimeString("en-GB", { hour12: false })} · cache-protected</div>
    `;
    $$("[data-watch]").forEach((b) => b.addEventListener("click", () => { selected = Number(b.dataset.watch); renderWatchBody(); }));
  };
  await load(true);
  timer(() => load(false), 10000);
}

/* ------------------------------- ADMIN ------------------------------- */

const ADMIN_TABS = [
  ["overview", "Overview", "health"],
  ["users", "Users", "users"],
  ["plans", "Plans", "plans"],
  ["bets", "Bets", "ticket"],
  ["deposits", "Deposits", "deposit"],
  ["withdrawals", "Withdrawals", "withdraw"],
  ["virtual", "Virtual", "ball"],
  ["payments", "Payments", "wallet"],
  ["support", "Support", "chat"],
  ["announcements", "Announcements", "megaphone"],
  ["analytics", "Analytics", "health"],
  ["settings", "Settings", "settings"],
  ["api", "API Health", "health"],
];

function adminShell(content, tab) {
  $("#app").innerHTML = `<div class="admin">
    <aside class="sidebar">
      <div class="side-brand"><div class="mark">G</div><div><b>GoalCron</b><span>ADMIN CONSOLE</span></div></div>
      <div class="side-nav">
        ${ADMIN_TABS.map(([id, label, ic]) => `<a class="side-item ${tab === id ? "active" : ""}" href="#/admin?tab=${id}">${icon(ic)}<span>${label}</span>${id === "support" ? `<span class="n hidden" id="sup-badge"></span>` : ""}</a>`).join("")}
        <a class="side-item" href="#/home">${icon("home")}<span>User app</span></a>
        <button class="side-item" id="admin-logout">${icon("logout")}<span>Log out</span></button>
      </div>
    </aside>
    <main class="admin-main">
      <div class="admin-head"><div><h1>${ADMIN_TABS.find((t) => t[0] === tab)?.[1] || "Admin"}</h1><div class="tiny dim">Signed in as ${esc(S.user.email)}</div></div>
      <div class="row" style="gap:7px"><a class="btn sm ghost" href="#/home">View app</a><button class="btn sm ghost" id="admin-refresh">${icon("refresh")}</button></div></div>
      <div id="admin-content"><div class="card"><div class="skel" style="height:100px"></div></div></div>
    </main>
  </div>`;
  $("#admin-logout").addEventListener("click", () => logout());
  $("#admin-refresh").addEventListener("click", () => renderAdminShell(tab));
}

function renderAdminShell(tab = "overview") {
  if (!S.user || S.user.role !== "admin") {
    toast("Admin access only", "error");
    location.hash = "#/home";
    return;
  }
  if (!ADMIN_TABS.some((t) => t[0] === tab)) tab = "overview";
  S.admin = S.admin || {};
  S.admin.tab = tab;
  adminShell("", tab);
  const map = { overview: adminOverview, users: adminUsers, plans: adminPlans, bets: adminBets, deposits: adminDeposits, withdrawals: adminWithdrawals, virtual: adminVirtual, payments: adminPayments, support: adminSupport, announcements: adminAnnouncements, analytics: adminAnalytics, settings: adminSettings, api: adminApi };
  map[tab]();
}

async function adminOverview() {
  try {
    const d = await api("/admin/overview");
    const health = d.api;
    $("#admin-content").innerHTML = `
      <div class="stats">
        ${[
          ["Total users", d.total_users, `${d.verified_users} verified`, ""],
          ["Total staked", money(d.total_staked), "all-time capital", ""],
          ["Total paid out", money(d.total_paid_out), "winning payouts", "green"],
          ["Gross profit", money(d.gross_profit), "staked − paid", "lime"],
          ["Pending withdrawals", d.pending_withdrawals, money(d.pending_withdrawals_amount) + " held", "amber"],
          ["Pending deposits", d.pending_deposits, money(d.pending_deposits_amount), "amber"],
          ["Active bets", d.active_bets, `${money(d.open_liability)} potential payout`, ""],
          ["Support inbox", d.unread_support, "unread tickets", "red"],
        ].map(([label, val, sub, cls]) => `<div class="stat"><span>${label}</span><b class="${cls}">${val}</b><small>${sub}</small></div>`).join("")}
      </div>
      <div class="grid" style="grid-template-columns:1.2fr .8fr;margin-top:14px">
        <div class="card">
          <div class="row between"><b>API-Football health</b><a class="tiny green" href="#/admin?tab=api">Details →</a></div>
          <div style="margin-top:10px">
            ${apiKeyRow("Key 1 (primary)", health.key1)}
            ${apiKeyRow("Key 2 (fallback)", health.key2)}
          </div>
          <div class="row" style="gap:7px;margin-top:10px">
            <button class="btn xs ghost" data-test-key="1">Test Key 1</button>
            <button class="btn xs ghost" data-test-key="2">Test Key 2</button>
            <button class="btn xs ghost" id="switch-keys">Switch Keys</button>
          </div>
          <div class="tiny dim" style="margin-top:9px">Last success: ${health.last_successful_fetch ? dateStr(Number(health.last_successful_fetch)) : "never"}</div>
        </div>
        <div class="card">
          <div class="row between"><b>Live operations</b><span class="pill">9 leagues</span></div>
          <div class="small muted" style="margin-top:8px">Force a settlement pass or refresh live data now.</div>
          <div class="row" style="gap:7px;margin-top:12px;flex-wrap:wrap">
            <button class="btn sm" id="run-settle">Settle bets</button>
            <button class="btn sm ghost" id="run-refresh">Refresh live</button>
          </div>
          <div class="divider"></div>
          <div class="row between small"><span class="muted">Bets won</span><b class="green">${d.bets_won}</b></div>
          <div class="row between small" style="margin-top:6px"><span class="muted">Bets lost</span><b class="red">${d.bets_lost}</b></div>
          <div class="row between small" style="margin-top:6px"><span class="muted">Open liability</span><b>${money(d.open_liability)}</b></div>
        </div>
      </div>
      <div class="card" style="margin-top:14px">
        <b>Recent admin alerts</b>
        <div id="admin-events" class="small muted" style="margin-top:8px">Loading…</div>
      </div>`;
    wireKeyButtons();
    $("#run-settle").addEventListener("click", async () => {
      try { const r = await api("/admin/settle", { method: "POST" }); toast(`Settled ${r.settled} of ${r.checked} active bets`); } catch (e) { toast(e.message, "error"); }
    });
    $("#run-refresh").addEventListener("click", async () => {
      try { const r = await api("/admin/refresh", { method: "POST" }); toast(r.stale ? "Live refresh failed — cache in use" : `Live refreshed (${r.count} fixtures)`, r.stale ? "warn" : ""); } catch (e) { toast(e.message, "error"); }
    });
    try {
      const ev = await api("/admin/admin-events");
      $("#admin-events").innerHTML = ev.events?.length ? ev.events.slice(0, 8).map((e) => `<div class="row between" style="padding:5px 0;border-bottom:1px solid rgba(27,50,38,.5)"><span>${esc(e.message)}</span><span class="tiny dim" style="white-space:nowrap">${timeStr(e.created_at)}</span></div>`).join("") : "No alerts yet.";
    } catch { $("#admin-events").textContent = "Could not load alerts."; }
  } catch (e) {
    $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`;
  }
}

function apiKeyRow(label, k) {
  const ok = k.status === "WORKING";
  const bad = k.status === "FAILED";
  return `<div class="api-key"><span class="status-dot ${ok ? "ok" : bad ? "bad" : ""}"></span>
    <div style="flex:1;min-width:0"><div class="row" style="gap:6px"><b class="small">${label}</b>${!k.configured ? `<span class="pill">not set</span>` : ""}</div>
    <div class="tiny dim">Used today ${k.requests_used_today} · remaining ${k.requests_remaining}${k.last_error ? " · " + esc(k.last_error.slice(0, 60)) : ""}</div></div>
    <span class="pill ${ok ? "won" : bad ? "lost" : ""}">${k.status}</span></div>`;
}

function wireKeyButtons() {
  $$("[data-test-key]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true; b.textContent = "Testing…";
    try {
      const d = await api("/admin/api-health/test", { method: "POST", body: { key: Number(b.dataset.testKey) } });
      toast(d.ok ? `Key ${d.key} working · plan ${d.plan || "?"}` : `Key ${d.key} failed`, d.ok ? "" : "error");
    } catch (e) { toast(e.message, "error"); }
    b.disabled = false; b.textContent = `Test Key ${b.dataset.testKey}`;
    if (route().params.get("tab") === "overview") adminOverview(); else adminApi();
  }));
  $("#switch-keys")?.addEventListener("click", async () => {
    try { const d = await api("/admin/api-health/switch", { method: "POST" }); toast("Primary key is now Key " + d.primary_key); adminOverview(); } catch (e) { toast(e.message, "error"); }
  });
}

async function adminUsers(search = "") {
  try {
    const d = await api("/admin/users?search=" + encodeURIComponent(search));
    $("#admin-content").innerHTML = `
      <div class="row" style="gap:8px;margin-bottom:12px"><input class="input" id="u-search" placeholder="Search name, email, phone or referral code…" value="${esc(search)}" style="max-width:420px" /><button class="btn sm" id="u-search-btn">Search</button></div>
      <div class="table-wrap"><table><thead><tr><th>User</th><th>Country</th><th>Deposit</th><th>Withdrawal</th><th>Status</th><th>Joined</th><th></th></tr></thead><tbody>
        ${(d.users || []).map((u) => `<tr><td><b>${esc(u.name)}</b><div class="tiny dim">${esc(u.email)}</div></td><td>${esc(u.country)}</td><td class="green">${money(u.deposit_balance)}</td><td class="lime">${money(u.withdrawal_balance)}</td>
          <td><span class="pill ${u.is_blocked ? "lost" : u.is_verified ? "won" : "pending"}">${u.is_blocked ? "Blocked" : u.is_verified ? "Active" : "Unverified"}</span></td><td class="tiny dim">${dateStr(u.created_at)}</td>
          <td><button class="btn xs ghost" data-user="${u.id}">Open</button></td></tr>`).join("") || `<tr><td colspan="7" class="dim">No users found.</td></tr>`}
      </tbody></table></div>`;
    $("#u-search-btn").addEventListener("click", () => adminUsers($("#u-search").value));
    $("#u-search").addEventListener("keydown", (e) => { if (e.key === "Enter") adminUsers($("#u-search").value); });
    $$("[data-user]").forEach((b) => b.addEventListener("click", () => openUserModal(b.dataset.user)));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

async function openUserModal(id) {
  try {
    const d = await api("/admin/users/" + id);
    const u = d.user;
    modal(`<div class="modal-head"><h3>${esc(u.name)}</h3><button data-close>${icon("x")}</button></div>
      <div class="row between"><div><div class="small">${esc(u.email)}</div><div class="tiny dim">${esc(u.phone)} · ${esc(u.country)} · ${esc(u.referral_code)}</div></div>
      <span class="pill ${u.is_blocked ? "lost" : "won"}">${u.is_blocked ? "Blocked" : "Active"}</span></div>
      <div class="bet-grid" style="grid-template-columns:1fr 1fr;margin:12px 0">
        <div><span>Deposit</span><b class="green">${money(u.deposit_balance)}</b></div><div><span>Withdrawal</span><b class="lime">${money(u.withdrawal_balance)}</b></div>
      </div>
      <div class="row between small"><span class="muted">Telegram</span><b>${u.telegram_linked ? "Linked" : "Not linked"}</b></div>
      <div class="row between small" style="margin-top:5px"><span class="muted">Referrals</span><b>${d.referrals}</b></div>
      <div class="row between small" style="margin-top:5px"><span class="muted">Withdrawal method</span><b class="tiny">${esc(u.withdrawal_network || "—")} ${esc((u.withdrawal_address || "").slice(0, 12))}</b></div>
      <div class="divider"></div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button class="btn xs ${u.is_blocked ? "" : "danger"}" id="um-block">${u.is_blocked ? "Unblock" : "Block user"}</button>
        <button class="btn xs ghost" id="um-msg">In-app message</button>
        <button class="btn xs ghost" id="um-email">Send email</button>
        <button class="btn xs ghost" id="um-tg">Send Telegram</button>
        <button class="btn xs ghost" id="um-avatar">Set photo</button>
        <button class="btn xs ghost" id="um-resetpin">Reset PIN</button>
        <input type="file" id="um-avatar-file" accept="image/*" class="hidden" />
        ${u.is_verified ? "" : `<button class="btn xs ghost" id="um-verify">Verify</button>`}
        <button class="btn xs ghost" id="um-adjust">Adjust balance</button>
      </div>
      <div class="divider"></div>
      <div class="tabs" style="margin-bottom:8px"><b class="small">Recent bets</b></div>
      <div style="max-height:200px;overflow:auto">${(d.bets || []).map((b) => `<div class="sel-row"><span class="small">${esc(b.plan_name)}</span><span class="dim tiny">${money(b.capital)}</span><span class="st ${b.status === "WON" ? "correct" : b.status === "LOST" ? "wrong" : ""}">${b.status}</span></div>`).join("") || `<div class="small dim">No bets.</div>`}</div>
      <div class="tabs" style="margin:10px 0 6px"><b class="small">Recent deposits</b></div>
      <div style="max-height:150px;overflow:auto">${(d.deposits || []).map((x) => `<div class="sel-row"><span class="small">${money(x.amount)}</span><span class="dim tiny">${dateStr(x.created_at)}</span><span class="st">${x.status}</span></div>`).join("") || `<div class="small dim">None.</div>`}</div>
    `);
    $("#um-block").addEventListener("click", async () => {
      await api(`/admin/users/${id}/block`, { method: "POST", body: { blocked: !u.is_blocked } });
      toast(u.is_blocked ? "User unblocked" : "User blocked"); $("#modal-root").innerHTML = ""; adminUsers();
    });
    $("#um-verify")?.addEventListener("click", async () => { await api(`/admin/users/${id}/verify`, { method: "POST" }); toast("User verified"); $("#modal-root").innerHTML = ""; adminUsers(); });
    $("#um-msg").addEventListener("click", () => adminMessageModal(id, "inapp"));
    $("#um-email").addEventListener("click", () => adminMessageModal(id, "email"));
    $("#um-tg").addEventListener("click", () => adminMessageModal(id, "telegram"));
    $("#um-avatar").addEventListener("click", () => $("#um-avatar-file").click());
    $("#um-avatar-file").addEventListener("change", async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try {
        const img = await compressAvatar(f);
        await api(`/admin/users/${id}/avatar`, { method: "POST", body: { image: img } });
        toast("Profile photo updated");
      } catch (ex) { toast(ex.message, "error"); }
      e.target.value = "";
    });
    $("#um-resetpin").addEventListener("click", async () => {
      if (!confirm("Reset this user's withdrawal PIN?")) return;
      try { await api(`/admin/users/${id}/reset-pin`, { method: "POST" }); toast("Withdrawal PIN reset"); } catch (e) { toast(e.message, "error"); }
    });
    $("#um-adjust").addEventListener("click", () => adminAdjustModal(id));
  } catch (e) { toast(e.message, "error"); }
}

function adminMessageModal(id, type) {
  const label = type === "email" ? "Send email" : type === "telegram" ? "Send Telegram" : "Send in-app message";
  modal(`<div class="modal-head"><h3>${label}</h3><button data-close>${icon("x")}</button></div>
    ${type === "email" ? `<div class="field"><label class="label">Subject</label><input class="input" id="am-subject" value="Message from GoalCron" /></div>` : ""}
    <div class="field"><label class="label">Message</label><textarea class="input" id="am-body" rows="5" placeholder="Write your message…"></textarea></div>
    ${type === "telegram" ? `<div class="hint" style="margin-bottom:9px">Delivered to the user's linked Telegram chat.</div>` : ""}
    <button class="btn block" id="am-send">${label}</button>`);
  $("#am-send").addEventListener("click", async () => {
    const body = $("#am-body").value.trim();
    if (!body) return toast("Write a message first", "error");
    try {
      const r = await api(`/admin/users/${id}/message`, { method: "POST", body: { type, message: body, subject: $("#am-subject")?.value } });
      toast(r.message || "Sent successfully"); $("#modal-root").innerHTML = "";
    } catch (e) { toast(e.message, "error"); }
  });
}

function adminAdjustModal(id) {
  modal(`<div class="modal-head"><h3>Adjust balance</h3><button data-close>${icon("x")}</button></div>
    <div class="field"><label class="label">Balance</label><select class="input" id="adj-bal"><option value="deposit">Deposit balance</option><option value="withdrawal">Withdrawal balance</option></select></div>
    <div class="field"><label class="label">Amount (negative to deduct)</label><input class="input" id="adj-amt" type="number" step="0.01" placeholder="100.00" /></div>
    <div class="field"><label class="label">Note</label><input class="input" id="adj-note" placeholder="Reason" /></div>
    <button class="btn block" id="adj-save">Apply adjustment</button>`);
  $("#adj-save").addEventListener("click", async () => {
    try {
      await api(`/admin/users/${id}/adjust`, { method: "POST", body: { balance: $("#adj-bal").value, amount: Math.round(Number($("#adj-amt").value) * 100), note: $("#adj-note").value } });
      toast("Balance adjusted"); $("#modal-root").innerHTML = "";
    } catch (e) { toast(e.message, "error"); }
  });
}

async function adminPlans() {
  try {
    const d = await api("/admin/plans");
    $("#admin-content").innerHTML = `
      <div class="row between" style="margin-bottom:12px"><span class="small muted">${(d.plans || []).length} plans</span><button class="btn sm" id="new-plan">${icon("plus")} New plan</button></div>
      <div class="table-wrap"><table><thead><tr><th>Plan</th><th>Rate</th><th>Min</th><th>Max</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${(d.plans || []).map((p) => `<tr><td><b>${esc(p.name)}</b><div class="tiny dim">${esc(p.description)}</div></td><td class="green b">${p.rate_percent}%</td><td>${p.min_matches}</td><td>${p.max_matches >= 999 ? "∞" : p.max_matches}</td>
        <td><span class="pill ${p.active ? "won" : "lost"}">${p.active ? "Active" : "Inactive"}</span></td>
        <td><button class="btn xs ghost" data-edit-plan="${p.id}">Edit</button> <button class="btn xs ghost" data-toggle-plan="${p.id}" data-active="${p.active}">${p.active ? "Disable" : "Enable"}</button> <button class="btn xs danger" data-del-plan="${p.id}">Delete</button></td></tr>`).join("")}
      </tbody></table></div>`;
    $("#new-plan").addEventListener("click", () => planModal());
    $$("[data-edit-plan]").forEach((b) => b.addEventListener("click", () => planModal((d.plans || []).find((p) => p.id === b.dataset.editPlan))));
    $$("[data-toggle-plan]").forEach((b) => b.addEventListener("click", async () => {
      await api(`/admin/plans/${b.dataset.togglePlan}`, { method: "PATCH", body: { active: b.dataset.active !== "1" } });
      toast("Plan updated"); adminPlans();
    }));
    $$("[data-del-plan]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Delete this plan? Plans with existing bets are deactivated instead.")) return;
      const r = await api(`/admin/plans/${b.dataset.delPlan}`, { method: "DELETE" });
      toast(r.message || "Plan deleted"); adminPlans();
    }));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

function planModal(p = null) {
  modal(`<div class="modal-head"><h3>${p ? "Edit plan" : "Create plan"}</h3><button data-close>${icon("x")}</button></div>
    <div class="field"><label class="label">Name</label><input class="input" id="pl-name" value="${esc(p?.name || "")}" placeholder="Cron 5" /></div>
    <div class="grid" style="grid-template-columns:1fr 1fr">
      <div class="field"><label class="label">Rate % per match</label><input class="input" id="pl-rate" type="number" step="0.1" value="${p?.rate_percent ?? 19}" /></div>
      <div class="field"><label class="label">Sort order</label><input class="input" id="pl-sort" type="number" value="${p?.sort_order ?? 0}" /></div>
      <div class="field"><label class="label">Min matches</label><input class="input" id="pl-min" type="number" value="${p?.min_matches ?? 5}" /></div>
      <div class="field"><label class="label">Max matches</label><input class="input" id="pl-max" type="number" value="${p?.max_matches ?? 10}" /></div>
    </div>
    <div class="field"><label class="label">Description</label><textarea class="input" id="pl-desc" rows="3">${esc(p?.description || "All selected clubs to Win OR all to Lose.")}</textarea></div>
    <button class="btn block" id="pl-save">${p ? "Save changes" : "Create plan"}</button>`);
  $("#pl-save").addEventListener("click", async () => {
    const body = { name: $("#pl-name").value, rate_percent: Number($("#pl-rate").value), min_matches: Number($("#pl-min").value), max_matches: Number($("#pl-max").value), description: $("#pl-desc").value, sort_order: Number($("#pl-sort").value) };
    try {
      if (p) await api("/admin/plans/" + p.id, { method: "PATCH", body });
      else await api("/admin/plans", { method: "POST", body });
      toast("Plan saved"); $("#modal-root").innerHTML = ""; S.plans = []; adminPlans();
    } catch (e) { toast(e.message, "error"); }
  });
}

let adminBetStatus = "ALL";
async function adminBets(search = "") {
  try {
    const d = await api(`/admin/bets?status=${adminBetStatus}&search=${encodeURIComponent(search)}`);
    $("#admin-content").innerHTML = `
      <div class="tabs">${["ALL", "ACTIVE", "WON", "LOST", "REFUNDED"].map((s) => `<button class="${adminBetStatus === s ? "active" : ""}" data-bs="${s}">${s}</button>`).join("")}</div>
      <div class="row" style="gap:8px;margin-bottom:12px"><input class="input" id="b-search" placeholder="Search user, email or bet id…" value="${esc(search)}" style="max-width:380px" /><button class="btn sm" id="b-search-btn">Search</button></div>
      <div class="table-wrap"><table><thead><tr><th>User</th><th>Plan</th><th>Matches</th><th>Stake</th><th>Profit</th><th>Status</th><th>Placed</th><th></th></tr></thead><tbody>
        ${(d.bets || []).map((b) => `<tr><td><b>${esc(b.user_name)}</b><div class="tiny dim">${esc(b.user_email)}</div></td><td>${esc(b.plan_name)}<div class="tiny dim">${b.rate_percent}%</div></td><td>${b.selections.length}/${b.selections_count}</td><td>${money(b.capital)}<div class="tiny dim">${b.pay_from}</div></td>
        <td class="green">${money(b.status === "WON" ? b.paid_profit : b.expected_profit)}</td><td><span class="pill ${b.status === "WON" ? "won" : b.status === "LOST" ? "lost" : b.status === "ACTIVE" ? "active" : "pending"}">${b.status}</span></td><td class="tiny dim">${dateStr(b.created_at)}</td>
        <td><button class="btn xs ghost" data-bet="${b.id}">View</button></td></tr>`).join("") || `<tr><td colspan="8" class="dim">No bets found.</td></tr>`}
      </tbody></table></div>`;
    $$("[data-bs]").forEach((b) => b.addEventListener("click", () => { adminBetStatus = b.dataset.bs; adminBets(); }));
    $("#b-search-btn").addEventListener("click", () => adminBets($("#b-search").value));
    $$("[data-bet]").forEach((b) => b.addEventListener("click", async () => {
      const r = await api("/admin/bets/" + b.dataset.bet);
      const x = r.bet;
      modal(`<div class="modal-head"><h3>Bet #${x.id.slice(-8).toUpperCase()}</h3><button data-close>${icon("x")}</button></div>
        <div class="bet-grid"><div><span>Stake</span><b>${money(x.capital)}</b></div><div><span>Profit</span><b class="green">${money(x.paid_profit || x.expected_profit)}</b></div><div><span>Status</span><b>${x.status}</b></div></div>
        <div class="small muted">${esc(x.plan_name)} · ${x.rate_percent}% · ${x.selections_count} matches · paid from ${x.pay_from}</div>
        <div class="divider"></div>
        ${x.selections.map((s) => `<div class="sel-row"><span class="pill ${s.prediction === "WIN" ? "won" : "lost"}">${s.prediction}</span><span>${esc(s.home_name)} v ${esc(s.away_name)}</span><span class="st ${(s.outcome || "").toLowerCase()}">${s.outcome || s.status_short} ${s.home_goals ?? ""}${s.home_goals !== null ? ":" + (s.away_goals ?? "") : ""}</span></div>`).join("")}
        ${x.result_note ? `<div class="tiny dim" style="margin-top:8px">${esc(x.result_note)}</div>` : ""}`);
    }));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

async function adminDeposits(status = "ALL") {
  try {
    const d = await api("/admin/deposits?status=" + status);
    $("#admin-content").innerHTML = `
      <div class="tabs">${["ALL", "PENDING", "APPROVED", "REJECTED"].map((s) => `<button class="${status === s ? "active" : ""}" data-ds="${s}">${s}</button>`).join("")}</div>
      <div class="table-wrap"><table><thead><tr><th>User</th><th>Amount</th><th>Network</th><th>Tx hash</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead><tbody>
      ${(d.deposits || []).map((x) => `<tr><td><b>${esc(x.user_name)}</b><div class="tiny dim">${esc(x.user_email)}</div></td><td class="green b">${money(x.amount)}</td><td>${esc(x.network || "")}</td><td class="tiny" style="max-width:180px;word-break:break-all">${esc(x.tx_hash || "")}</td>
        <td><span class="pill ${x.status === "APPROVED" ? "won" : x.status === "REJECTED" ? "lost" : "pending"}">${x.status}</span></td><td class="tiny dim">${dateStr(x.created_at)}</td>
        <td>${x.status === "PENDING" ? `<button class="btn xs" data-dep-ok="${x.id}">Approve</button> <button class="btn xs danger" data-dep-no="${x.id}">Reject</button>` : "—"}</td></tr>`).join("") || `<tr><td colspan="7" class="dim">No deposits.</td></tr>`}
      </tbody></table></div>`;
    $$("[data-ds]").forEach((b) => b.addEventListener("click", () => adminDeposits(b.dataset.ds)));
    $$("[data-dep-ok]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Approve and credit this deposit?")) return;
      try { await api(`/admin/deposits/${b.dataset.depOk}/approve`, { method: "POST" }); toast("Deposit approved and credited"); adminDeposits(status); } catch (e) { toast(e.message, "error"); }
    }));
    $$("[data-dep-no]").forEach((b) => b.addEventListener("click", async () => {
      const reason = prompt("Reason for rejecting this deposit?") || "";
      try { await api(`/admin/deposits/${b.dataset.depNo}/reject`, { method: "POST", body: { reason } }); toast("Deposit rejected"); adminDeposits(status); } catch (e) { toast(e.message, "error"); }
    }));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

async function adminWithdrawals(status = "ALL") {
  try {
    const d = await api("/admin/withdrawals?status=" + status);
    $("#admin-content").innerHTML = `
      <div class="tabs">${["ALL", "PENDING", "PAID", "REJECTED"].map((s) => `<button class="${status === s ? "active" : ""}" data-ws="${s}">${s}</button>`).join("")}</div>
      <div class="table-wrap"><table><thead><tr><th>User</th><th>Amount</th><th>Network</th><th>Address</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead><tbody>
      ${(d.withdrawals || []).map((x) => `<tr><td><b>${esc(x.user_name)}</b><div class="tiny dim">${esc(x.user_email)}</div></td><td class="lime b">${money(x.amount)}</td><td>${esc(x.network)}</td><td class="tiny" style="max-width:160px;word-break:break-all">${esc(x.address)}</td>
        <td><span class="pill ${x.status === "PAID" ? "won" : x.status === "REJECTED" ? "lost" : "pending"}">${x.status}</span></td><td class="tiny dim">${dateStr(x.created_at)}</td>
        <td>${x.status === "PENDING" ? `<button class="btn xs" data-wd-ok="${x.id}">Approve</button> <button class="btn xs danger" data-wd-no="${x.id}">Reject</button>` : "—"}</td></tr>`).join("") || `<tr><td colspan="7" class="dim">No withdrawals.</td></tr>`}
      </tbody></table></div>`;
    $$("[data-ws]").forEach((b) => b.addEventListener("click", () => adminWithdrawals(b.dataset.ws)));
    $$("[data-wd-ok]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Mark this withdrawal as paid? Confirm you have sent the crypto first.")) return;
      try { await api(`/admin/withdrawals/${b.dataset.wdOk}/approve`, { method: "POST" }); toast("Withdrawal marked paid"); adminWithdrawals(status); } catch (e) { toast(e.message, "error"); }
    }));
    $$("[data-wd-no]").forEach((b) => b.addEventListener("click", async () => {
      const reason = prompt("Reason for rejecting this withdrawal? Funds will be refunded.") || "";
      try { await api(`/admin/withdrawals/${b.dataset.wdNo}/reject`, { method: "POST", body: { reason } }); toast("Withdrawal rejected and refunded"); adminWithdrawals(status); } catch (e) { toast(e.message, "error"); }
    }));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

let adminTicketUser = null;
async function adminSupport() {
  try {
    const d = await api("/admin/support/tickets");
    $("#admin-content").innerHTML = `
      <div class="row between" style="margin-bottom:10px"><span class="small muted">${(d.tickets || []).length} conversations</span>
        <button class="btn sm ghost" id="support-online">Toggle online status</button></div>
      <div class="chat-admin">
        <div class="tickets" style="border:1px solid var(--line);border-radius:12px;overflow:auto;max-height:600px;background:#08120c">
          ${(d.tickets || []).map((t) => `<div class="ticket ${adminTicketUser === t.user_id ? "active" : ""}" data-ticket="${t.user_id}"><div class="av">${initials(t.user_name)}</div>
            <div style="flex:1;min-width:0"><div class="row between"><b class="tiny">${esc(t.user_name)}</b><span class="tiny dim">${timeStr(t.last_message_at)}</span></div>
            <div class="tiny dim" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.last_message || "")}</div></div>
            ${t.unread_admin_count ? `<span class="unread">${t.unread_admin_count}</span>` : ""}</div>`).join("") || `<div class="empty small">No support conversations yet.</div>`}
        </div>
        <div class="card" id="admin-chat" style="padding:12px"><div class="empty"><b>Select a conversation</b><div class="small">Tickets are sorted by newest message.</div></div></div>
      </div>`;
    $("#support-online").addEventListener("click", async () => {
      const on = !(S.config?.support_online);
      await api("/admin/support/online", { method: "POST", body: { online: on } });
      S.config.support_online = on; toast(on ? "You are marked online" : "You are marked offline");
    });
    $$("[data-ticket]").forEach((b) => b.addEventListener("click", () => openAdminChat(b.dataset.ticket)));
    if (adminTicketUser) openAdminChat(adminTicketUser);
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

async function openAdminChat(userId) {
  adminTicketUser = userId;
  $$("[data-ticket]").forEach((x) => x.classList.toggle("active", x.dataset.ticket === userId));
  const load = async (first = false) => {
    try {
      const d = await api("/admin/support/tickets/" + userId);
      const box = $("#admin-chat");
      if (!box) return;
      if (first) {
        box.innerHTML = `
          <div class="row between" style="margin-bottom:8px"><div><b>${esc(d.user.name)}</b><div class="tiny dim">${esc(d.user.email)}</div></div>
            <div style="text-align:right"><div class="tiny dim">Deposit ${money(d.user.deposit_balance)} · W/d ${money(d.user.withdrawal_balance)}</div><div class="tiny dim">${d.active_bets} active bets · last dep ${d.last_deposit ? money(d.last_deposit.amount) : "—"}</div></div></div>
          <div class="row" style="gap:6px;margin-bottom:8px"><span class="pill ${d.ticket?.status === "closed" ? "lost" : "won"}">${d.ticket?.status || "open"}</span>
            <button class="btn xs ghost" id="ticket-status">${d.ticket?.status === "closed" ? "Reopen" : "Mark resolved"}</button>
            <button class="btn xs ghost" id="ticket-msg">Send user a message</button></div>
          <div class="chat-wrap" style="height:380px">
            <div class="chat-scroll" id="admin-chat-scroll">${d.messages.map((m) => chatBubble(m)).join("") || `<div class="empty small">No messages yet.</div>`}</div>
            <div class="chips" style="margin-bottom:5px">${["Hello 👋 how can we help?", "Please share your transaction hash.", "Your withdrawal is being reviewed.", "Your deposit has been credited.", "Thanks for reaching out!"].map((q) => `<button class="chip" data-quick="${esc(q)}">${esc(q)}</button>`).join("")}</div>
            <div class="chat-input"><textarea id="admin-reply" placeholder="Reply as support…" rows="1"></textarea><button class="btn" id="admin-send">${icon("send")}</button></div>
          </div>`;
        const sc = $("#admin-chat-scroll"); sc.scrollTop = sc.scrollHeight;
        $("#ticket-status").addEventListener("click", async () => {
          await api(`/admin/support/tickets/${userId}/status`, { method: "POST", body: { status: d.ticket?.status === "closed" ? "open" : "closed" } });
          toast("Ticket updated"); openAdminChat(userId);
        });
        $("#ticket-msg").addEventListener("click", () => adminMessageModal(userId, "inapp"));
        $$("[data-quick]").forEach((b) => b.addEventListener("click", () => { $("#admin-reply").value = b.dataset.quick; }));
        const send = async () => {
          const msg = $("#admin-reply").value.trim();
          if (!msg) return;
          $("#admin-reply").value = "";
          try { await api(`/admin/support/tickets/${userId}/reply`, { method: "POST", body: { message: msg } }); openAdminChat(userId); } catch (e) { toast(e.message, "error"); }
        };
        $("#admin-send").addEventListener("click", send);
        $("#admin-reply").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
        $("#admin-reply").addEventListener("input", debounce(() => api(`/admin/support/typing/${userId}`, { method: "POST", body: { typing: true } }).catch(() => {}), 500));
      } else {
        const sc = $("#admin-chat-scroll");
        if (!sc) return;
        const near = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 60;
        sc.innerHTML = d.messages.map((m) => chatBubble(m)).join("") || `<div class="empty small">No messages.</div>`;
        if (near) sc.scrollTop = sc.scrollHeight;
      }
    } catch (e) { toast(e.message, "error"); }
  };
  await load(true);
  if (window.__adminChatTimer) clearInterval(window.__adminChatTimer);
  window.__adminChatTimer = setInterval(() => load(false), 3000);
}

async function adminAnnouncements() {
  try {
    const d = await api("/admin/announcements");
    $("#admin-content").innerHTML = `
      <div class="grid" style="grid-template-columns:1fr 1fr">
        <div class="card">
          <b>New announcement</b>
          <div class="field" style="margin-top:10px"><label class="label">Title</label><input class="input" id="an-title" placeholder="New month, new winners 🎉" /></div>
          <div class="field"><label class="label">Message</label><textarea class="input" id="an-msg" rows="4" placeholder="Write the announcement…"></textarea></div>
          <div class="field"><label class="label">Send via</label><select class="input" id="an-via"><option value="push_telegram">Push + Telegram</option><option value="email">Email</option><option value="both">Both</option></select></div>
          <button class="btn block" id="an-send">Send announcement</button>
          <div class="hint">Email requires a Brevo or Resend key in Settings.</div>
        </div>
        <div class="card"><b>Recent announcements</b>
          <div style="margin-top:8px">${(d.announcements || []).map((a) => `<div style="padding:8px 0;border-bottom:1px solid rgba(27,50,38,.5)"><div class="row between"><b class="small">${esc(a.title)}</b><span class="tiny dim">${dateStr(a.created_at)}</span></div><div class="tiny muted">${esc(a.message)}</div><div class="tiny dim">via ${esc(a.send_via)}</div></div>`).join("") || `<div class="small dim">No announcements yet.</div>`}</div>
        </div>
      </div>`;
    $("#an-send").addEventListener("click", async () => {
      const title = $("#an-title").value.trim(), message = $("#an-msg").value.trim();
      if (!title || !message) return toast("Title and message are required", "error");
      const btn = $("#an-send"); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Sending…';
      try {
        const r = await api("/admin/announcements", { method: "POST", body: { title, message, send_via: $("#an-via").value } });
        toast(`Sent to ${r.recipients} users (${r.emails} emails)`); adminAnnouncements();
      } catch (e) { toast(e.message, "error"); btn.disabled = false; btn.textContent = "Send announcement"; }
    });
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

async function adminSettings() {
  try {
    const d = await api("/admin/settings");
    const s = d.settings;
    const num = (k, label, hint = "") => `<div class="field"><label class="label">${label}</label><input class="input" id="st-${k}" type="number" step="0.01" value="${esc(s[k] || "")}" /><div class="hint">${hint}</div></div>`;
    const txt = (k, label, hint = "") => `<div class="field"><label class="label">${label}</label><input class="input" id="st-${k}" value="${esc(s[k] || "")}" /><div class="hint">${hint}</div></div>`;
    const chk = (k, label) => `<div class="row between" style="padding:8px 0;border-bottom:1px solid rgba(27,50,38,.5)"><span class="small">${label}</span><input type="checkbox" id="st-${k}" ${s[k] === "1" ? "checked" : ""} style="width:18px;height:18px;accent-color:#12d97c" /></div>`;
    $("#admin-content").innerHTML = `
      <div class="grid" style="grid-template-columns:1fr 1fr">
        <div class="card">
          <b>Wallet limits</b>
          <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:10px">
            ${num("min_deposit", "Min deposit (cents)", "1000 = $10.00")}
            ${num("min_withdrawal", "Min withdrawal (cents)", "1000 = $10.00")}
            ${num("referral_bonus", "Referral bonus (cents)")}
            ${num("large_win_threshold", "Large win alert (cents)", "50000 = $500")}
          </div>
          <div class="divider"></div>
          <b>Crypto deposit</b>
          <div style="margin-top:8px">${txt("deposit_network", "Deposit network")}${txt("deposit_address", "Deposit address", "Shown to users on the Wallet page")}${txt("withdrawal_networks", "Withdrawal networks (comma separated)")}</div>
        </div>
        <div class="card">
          <b>Football data</b>
          <div style="margin-top:8px">
            ${txt("current_season", "Current season", "2025 = 2025/26. Free API keys support 2022–2024 only and will auto-fallback.")}
            ${txt("fallback_season", "Fallback season", "Used automatically when the current season is not in your API plan")}
            ${num("live_cache_seconds", "Live cache (seconds)", "Free plan: 100 requests/day per key. 900 is recommended.")}
            ${num("fixtures_cache_seconds", "Fixtures cache (seconds)")}
            ${num("settlement_cache_seconds", "Settlement cache (seconds)")}
          </div>
        </div>
        <div class="card">
          <b>API-Football keys</b>
          <div style="margin-top:8px">
            <div class="field"><label class="label">Key 1 — primary ${s.api_key_1_set ? "(saved)" : ""}</label><input class="input" id="st-api_football_key_1" type="password" placeholder="${s.api_key_1_set ? "•••••••• leave blank to keep" : "Paste Key 1"}" /></div>
            <div class="field"><label class="label">Key 2 — fallback ${s.api_key_2_set ? "(saved)" : ""}</label><input class="input" id="st-api_football_key_2" type="password" placeholder="${s.api_key_2_set ? "•••••••• leave blank to keep" : "Paste Key 2"}" /></div>
            <div class="hint">Only two keys exist. Key 1 is always tried first; Key 2 is used only when Key 1 fails.</div>
          </div>
        </div>
        <div class="card">
          <b>Admin Telegram</b>
          <div class="row between small" style="margin-top:9px"><span class="muted">Status</span><b class="${s.admin_telegram_chat_id ? "green" : "amber"}">${s.admin_telegram_chat_id ? "Linked" : "Not linked"}</b></div>
          <div class="row between small" style="margin-top:5px"><span class="muted">Bot</span><b>${esc(S.config?.telegram_username || "@Goalcron_info_bot")}</b></div>
          <div class="hint">Open the bot, send /start, then send your admin email to link admin alerts.</div>
          <a class="btn sm dark block" style="margin-top:8px" target="_blank" rel="noopener" href="https://t.me/${esc((S.config?.telegram_username || "@Goalcron_info_bot").replace("@", ""))}">Open Telegram bot</a>
        </div>
        <div class="card">
          <b>Email + notifications</b>
          <div style="margin-top:8px">
            ${txt("email_from", "Email from address")}
            <div class="field"><label class="label">Brevo API key ${s.brevo_api_key_set ? "(saved)" : ""}</label><input class="input" id="st-brevo_api_key" type="password" placeholder="${s.brevo_api_key_set ? "•••••••• leave blank to keep" : "xkeysib-…"}" /><div class="hint">Also supports Resend via the EMAIL_API_KEY worker secret.</div></div>
            <button class="btn sm ghost" id="email-test-btn" type="button" style="margin-bottom:10px">Send test email</button>
            ${chk("email_enabled", "Email enabled")}
            ${chk("push_enabled", "Web push enabled")}
            ${chk("telegram_enabled", "Telegram notifications enabled")}
            ${chk("verification_email", "Email verification available")}
            ${chk("verification_telegram", "Telegram verification available")}
          </div>
        </div>
      </div>
      <button class="btn block" style="margin-top:14px;max-width:300px" id="st-save">Save settings</button>`;
    $("#email-test-btn").addEventListener("click", async () => {
      const btn = $("#email-test-btn"); btn.disabled = true; btn.textContent = "Sending…";
      try {
        const r = await api("/admin/email-test", { method: "POST", body: { email: "palitodev3@yahoo.com" } });
        toast(r.ok ? "Test email sent to " + r.to : "Email failed: " + (r.error || "unknown error"), r.ok ? "" : "error");
      } catch (e) { toast(e.message, "error"); }
      btn.disabled = false; btn.textContent = "Send test email";
    });
    $("#st-save").addEventListener("click", async () => {
      const body = {};
      ["min_deposit","min_withdrawal","referral_bonus","large_win_threshold","deposit_network","deposit_address","withdrawal_networks","current_season","fallback_season","live_cache_seconds","fixtures_cache_seconds","settlement_cache_seconds","email_from","brevo_api_key","api_football_key_1","api_football_key_2"].forEach((k) => { const el = $("#st-" + k); if (el && el.value !== "") body[k] = el.value; });
      ["email_enabled","push_enabled","telegram_enabled","verification_email","verification_telegram"].forEach((k) => { const el = $("#st-" + k); if (el) body[k] = el.checked ? "1" : "0"; });
      try { await api("/admin/settings", { method: "PATCH", body }); toast("Settings saved"); S.config = null; adminSettings(); } catch (e) { toast(e.message, "error"); }
    });
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

async function adminApi() {
  try {
    const h = await api("/admin/api-health");
    const logs = await api("/admin/api-logs");
    $("#admin-content").innerHTML = `
      <div class="grid" style="grid-template-columns:1fr 1fr">
        <div class="card">
          <div class="row between"><b>Key status</b><span class="pill">Primary: Key ${esc(h.primary_key)}</span></div>
          <div style="margin-top:10px">${apiKeyRow("API_FOOTBALL_KEY_1 (primary)", h.key1)}${apiKeyRow("API_FOOTBALL_KEY_2 (fallback)", h.key2)}</div>
          <div class="row" style="gap:7px;margin-top:10px"><button class="btn sm ghost" data-test-key="1">Test Key 1</button><button class="btn sm ghost" data-test-key="2">Test Key 2</button><button class="btn sm" id="switch-keys">Switch Keys</button></div>
          <div class="tiny dim" style="margin-top:10px">Key 1 is always called first. Key 2 is only used if Key 1 returns 401/403/429, times out, returns empty data or an invalid-key error.</div>
        </div>
        <div class="card">
          <b>Health summary</b>
          <div class="row between small" style="margin-top:9px"><span class="muted">Last successful fetch</span><b>${h.last_successful_fetch ? dateStr(Number(h.last_successful_fetch)) : "never"}</b></div>
          <div class="row between small" style="margin-top:6px"><span class="muted">Live cache TTL</span><b>${h.cache.live_seconds}s</b></div>
          <div class="row between small" style="margin-top:6px"><span class="muted">Fixtures cache TTL</span><b>${h.cache.fixtures_seconds}s</b></div>
          <div class="divider"></div>
          <div class="tiny dim">Last error</div>
          <div class="small" style="color:#ffb3bc;word-break:break-word">${esc(h.last_error || "None")}</div>
        </div>
      </div>
      <div class="card" style="margin-top:14px"><b>Recent API calls</b>
        <div class="table-wrap" style="margin-top:9px"><table><thead><tr><th>Time</th><th>Key</th><th>Endpoint</th><th>Status</th><th>Remaining</th><th>Error</th></tr></thead><tbody>
          ${(logs.logs || []).slice(0, 40).map((l) => `<tr><td class="tiny dim">${dateStr(l.created_at)}</td><td class="tiny">${esc(l.key_name || "")}</td><td class="tiny" style="max-width:240px;word-break:break-all">${esc(l.endpoint)}</td><td><span class="pill ${l.ok ? "won" : "lost"}">${l.status || "ERR"}</span></td><td>${l.remaining ?? "—"}</td><td class="tiny" style="max-width:260px;word-break:break-word">${esc(l.error || "")}</td></tr>`).join("") || `<tr><td colspan="6" class="dim">No API calls logged yet.</td></tr>`}
        </tbody></table></div>
      </div>`;
    wireKeyButtons();
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}


/* ------------------------------- VIRTUAL GAME ------------------------------- */

function vState() {
  if (!S.virtual) {
    S.virtual = { planId: null, selections: {}, page: 1, matches: [], filters: { league: "", team: "", search: "", sort: "kickoff" }, teams: [], leagues: [], loading: false, total: 0, hasMore: false, live: 0 };
  }
  return S.virtual;
}
const vlogo = (t) => `<span class="vlogo" style="background:${esc(t.color || "#12d97c")}">${esc(t.short || "VC")}</span>`;

async function renderVirtual() {
  await ensurePlans();
  const st = vState();
  let leagues = [], teams = [];
  try {
    [leagues, teams] = await Promise.all([api("/virtual/leagues"), api("/virtual/teams")]);
  } catch (e) { toast(e.message, "error"); }
  st.leagues = leagues.leagues || [];
  st.teams = teams.teams || [];

  mount(`
    <div class="row between" style="margin-bottom:10px">
      <div><h2 style="margin:0;font-size:19px">Virtual Football</h2><div class="tiny dim">310 teams · 4 leagues · new round every 3 minutes</div></div>
      <span class="pill ${st.live ? "live" : ""}" id="v-live-pill">${st.live ? '<span class="dot"></span>' : ""}${st.live} LIVE</span>
    </div>
    <div class="card tight glow">
      <div class="label" style="margin-bottom:6px">Choose a plan</div>
      <div class="plan-pick" id="v-plans">
        ${S.plans.map((p) => `<button data-vplan="${p.id}" class="${st.planId === p.id ? "active" : ""}"><b>${esc(p.name)}</b><span>${p.rate_percent}% · min ${p.min_matches}</span></button>`).join("")}
      </div>
      <div class="row" style="gap:7px;margin-top:8px">
        <div style="position:relative;flex:1"><input class="input" id="v-search" placeholder="Search team…" style="padding-left:32px" value="${esc(st.filters.search)}" /><span style="position:absolute;left:10px;top:11px;color:var(--dim);width:15px">${icon("search")}</span></div>
        <select class="input" id="v-sort" style="width:118px"><option value="kickoff" ${st.filters.sort === "kickoff" ? "selected" : ""}>By kickoff</option><option value="live" ${st.filters.sort === "live" ? "selected" : ""}>Live first</option></select>
      </div>
      <div class="row" style="gap:7px;margin-top:7px">
        <select class="input" id="v-league"><option value="">All leagues</option>${st.leagues.map((l) => `<option value="${l.id}" ${st.filters.league === l.id ? "selected" : ""}>${esc(l.name)} (${l.teams})</option>`).join("")}</select>
        <select class="input" id="v-team"><option value="">All teams</option>${st.teams.map((t) => `<option value="${t.id}" data-league="${t.league_id}" ${st.filters.team === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
      </div>
    </div>
    <div class="row between" style="margin:10px 0 8px"><span class="tiny muted" id="v-count">Loading virtual fixtures…</span><button class="btn xs ghost" id="v-refresh">${icon("refresh")}</button></div>
    <div id="v-notice"></div>
    <div id="v-list"><div class="card"><div class="skel" style="height:60px"></div></div></div>
    <div style="text-align:center;margin:12px 0"><button class="btn ghost sm ${st.hasMore ? "" : "hidden"}" id="v-more">Load more</button></div>
    <div style="height:132px"></div>
    <div id="vbar-root"></div>
  `, "matches");

  st.planId = st.planId && findPlan(st.planId) ? st.planId : null;
  renderVirtualBar();
  await vLoad(true);

  $$("#v-plans [data-vplan]").forEach((b) => b.addEventListener("click", () => {
    st.planId = b.dataset.vplan;
    $$("#v-plans [data-vplan]").forEach((x) => x.classList.toggle("active", x.dataset.vplan === st.planId));
    renderVirtualMatches(); renderVirtualBar();
  }));
  $("#v-search").addEventListener("input", debounce((e) => { st.filters.search = e.target.value; vLoad(true); }, 350));
  $("#v-sort").addEventListener("change", (e) => { st.filters.sort = e.target.value; vLoad(true); });
  $("#v-league").addEventListener("change", (e) => {
    st.filters.league = e.target.value;
    st.filters.team = "";
    $$("#v-team option").forEach((o) => {
      if (!o.value) return;
      o.hidden = !!st.filters.league && o.dataset.league !== st.filters.league;
    });
    $("#v-team").value = "";
    vLoad(true);
  });
  $("#v-team").addEventListener("change", (e) => { st.filters.team = e.target.value; vLoad(true); });
  $("#v-refresh").addEventListener("click", () => vLoad(true));
  $("#v-more")?.addEventListener("click", () => { st.page++; vLoad(false); });
  document.addEventListener("click", vPickHandler);
  timer(() => vLoad(false, true), 15000);
}

async function vLoad(reset, silent) {
  const st = vState();
  if (st.loading) return;
  st.loading = true;
  if (reset) { st.page = 1; st.matches = []; }
  try {
    const d = await api("/virtual/matches?" + qs({ ...st.filters, page: st.page, limit: 20 }));
    st.matches = reset ? d.matches : [...st.matches, ...d.matches];
    st.total = d.total || 0;
    st.hasMore = !!d.has_more;
    st.live = d.live_count || 0;
    if (!silent) renderVirtualMatches();
    else { const c = $("#v-count"); if (c) c.textContent = `${st.total} virtual matches · ${st.live} live now`; }
    const pill = $("#v-live-pill");
    if (pill) pill.innerHTML = `${st.live ? '<span class="dot"></span>' : ""}${st.live} LIVE`;
    const count = $("#v-count");
    if (count) count.textContent = `${st.total} virtual matches · ${st.live} live now`;
    const more = $("#v-more");
    if (more) more.classList.toggle("hidden", !st.hasMore);
    $("#v-notice").innerHTML = st.live ? "" : "";
  } catch (e) {
    if (!silent) $("#v-list").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`;
  } finally {
    st.loading = false;
  }
}

function renderVirtualMatches() {
  const st = vState();
  const root = $("#v-list");
  if (!root) return;
  if (!st.matches.length) {
    root.innerHTML = `<div class="card empty"><div class="ico">🎮</div><b>No virtual fixtures</b><div class="small">A new round starts every 3 minutes.</div></div>`;
    return;
  }
  const groups = new Map();
  for (const m of st.matches) {
    if (!groups.has(m.league_id)) groups.set(m.league_id, { league: m.league, matches: [] });
    groups.get(m.league_id).matches.push(m);
  }
  const plan = st.planId ? findPlan(st.planId) : null;
  root.innerHTML = [...groups.values()].map((g) => `
    <div class="league-block">
      <div class="league-head"><div class="flag">V</div><b>${esc(g.league)}</b><span>${g.matches.length} fixtures</span></div>
      ${g.matches.map((m) => vMatchCard(m, plan)).join("")}
    </div>`).join("");
}

function vMatchCard(m, plan) {
  const st = vState();
  const sel = st.selections[m.id];
  const live = m.live;
  const showScore = live || m.finished;
  const badge = m.finished ? `<span class="pill">FT</span>` : live ? `<span class="pill live"><span class="dot"></span>${m.minute}'</span>` : `<span class="pill">${timeStr(m.kickoff)}</span>`;
  return `<div class="match vmatch" data-vmid="${m.id}">
    <div class="match-top"><span class="match-time">ROUND ${m.round_no} · ${dateStr(m.kickoff)}</span>${badge}</div>
    <div class="teams">
      <div>
        <div class="team">${vlogo({ short: m.home.short, color: m.home.color })}<span class="tn">${esc(m.home.name)}</span></div>
        <div class="team">${vlogo({ short: m.away.short, color: m.away.color })}<span class="tn">${esc(m.away.name)}</span></div>
      </div>
      <div style="text-align:right">
        ${showScore ? `<div class="vscore">${m.home_goals}<span class="dim">:</span>${m.away_goals}</div>${live ? `<div class="vstatus">${m.minute}'</div>` : ""}` : `<div class="tiny dim">${timeStr(m.kickoff)}</div>`}
      </div>
    </div>
    ${plan ? (m.betting ? `<div class="pred-row">
      <button class="pred win ${sel?.prediction === "WIN" ? "sel" : ""}" data-vpick="WIN" data-vid="${m.id}" data-vhome="${esc(m.home.name.split(" ").slice(1).join(" "))}">${esc(m.home.name.replace("Virtual ", "").split(" ")[0])} WIN</button>
      <button class="pred loss ${sel?.prediction === "LOSS" ? "sel" : ""}" data-vpick="LOSS" data-vid="${m.id}" data-vhome="${esc(m.home.name.split(" ").slice(1).join(" "))}">${esc(m.home.name.replace("Virtual ", "").split(" ")[0])} LOSS</button>
    </div>` : `<div class="tiny dim" style="margin-top:8px">${m.finished ? "Finished" : "Live betting closed for this fixture"}</div>`) : `<div class="tiny dim" style="margin-top:8px">Select a plan above to bet on this fixture.</div>`}
  </div>`;
}

function vPickHandler(e) {
  const btn = e.target.closest("[data-vpick]");
  if (!btn || btn.disabled) return;
  const st = vState();
  if (!st.planId) { toast("Select a plan first.", "warn"); return; }
  const id = btn.dataset.vid;
  const m = st.matches.find((x) => x.id === id);
  const plan = findPlan(st.planId);
  if (!m || !plan) return;
  const cur = st.selections[id];
  if (cur && cur.prediction === btn.dataset.vpick) delete st.selections[id];
  else {
    const n = Object.keys(st.selections).length;
    if (!cur && plan.max_matches < 999 && n >= plan.max_matches) { toast(`This plan allows maximum ${plan.max_matches} matches.`, "error"); return; }
    st.selections[id] = { match: m, prediction: btn.dataset.vpick };
  }
  document.querySelectorAll(`.vmatch[data-vmid="${id}"] .pred`).forEach((b) => {
    b.classList.toggle("sel", !!st.selections[id] && b.dataset.vpick === st.selections[id].prediction);
  });
  renderVirtualBar();
}

function renderVirtualBar() {
  const root = $("#vbar-root");
  if (!root) return;
  const st = vState();
  const plan = st.planId ? findPlan(st.planId) : null;
  if (!plan) { root.innerHTML = ""; return; }
  const n = Object.keys(st.selections).length;
  const max = plan.max_matches >= 999 ? Infinity : plan.max_matches;
  const ok = n >= plan.min_matches && n <= max;
  root.innerHTML = `<div class="vbar"><div class="vbar-inner">
    <div style="flex:1;min-width:0"><div class="row" style="gap:5px"><b style="font-size:12px">${esc(plan.name)}</b><span class="pill">${plan.rate_percent}%/match</span></div>
    <div class="tiny dim">${n} selected · min ${plan.min_matches}${max !== Infinity ? " · max " + max : ""}</div></div>
    <button class="btn sm" id="v-review" ${ok ? "" : "disabled"}>${ok ? "Review bet" : `Need ${Math.max(0, plan.min_matches - n)} more`}</button>
  </div></div>`;
  $("#v-review")?.addEventListener("click", openVirtualPlaceModal);
}

function openVirtualPlaceModal() {
  const st = vState();
  const plan = findPlan(st.planId);
  const sels = Object.values(st.selections);
  if (!plan || sels.length < plan.min_matches) return;
  const dep = S.user.deposit_balance, wd = S.user.withdrawal_balance;
  modal(`<div class="modal-head"><h3>Place ${esc(plan.name)} · Virtual</h3><button data-close>${icon("x")}</button></div>
    <div class="card tight" style="margin-bottom:10px">
      <div class="row between small"><span class="muted">Selections</span><b>${sels.length} virtual matches</b></div>
      <div class="row between small" style="margin-top:5px"><span class="muted">Rate</span><b class="green">${plan.rate_percent}% per match</b></div>
    </div>
    <div style="max-height:150px;overflow:auto;margin-bottom:10px">${sels.map((s) => `<div class="sel-row"><span class="pill ${s.prediction === "WIN" ? "won" : "lost"}">${s.prediction}</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.match.home.name)} v ${esc(s.match.away.name)}</span></div>`).join("")}</div>
    <div class="field"><label class="label">Capital (stake)</label><input class="input" id="v-cap" type="number" min="1" step="0.01" placeholder="0.00" inputmode="decimal" /></div>
    <div class="field"><label class="label">Pay from</label>
      <div class="methods">
        <button class="method active" data-vpay="deposit"><b>Deposit</b><span>${money(dep)}</span></button>
        <button class="method" data-vpay="withdrawal"><b>Withdrawal</b><span>${money(wd)}</span></button>
      </div><input type="hidden" id="v-payfrom" value="deposit" /></div>
    <div class="card tight" style="margin-bottom:10px">
      <div class="row between small"><span class="muted">Expected profit</span><b class="green" id="v-profit">$0.00</b></div>
      <div class="row between small" style="margin-top:5px"><span class="muted">Expected payout</span><b id="v-payout">$0.00</b></div>
    </div>
    <div id="v-err"></div>
    <button class="btn block" id="v-place">Place virtual bet</button>`);
  const upd = () => {
    const c = Math.round(Number($("#v-cap").value || 0) * 100);
    const profit = Math.round(c * plan.rate_percent / 100) * sels.length;
    $("#v-profit").textContent = money(profit);
    $("#v-payout").textContent = money(c + profit);
  };
  $("#v-cap").addEventListener("input", upd);
  $$("[data-vpay]").forEach((b) => b.addEventListener("click", () => {
    $$("[data-vpay]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); $("#v-payfrom").value = b.dataset.vpay;
  }));
  $("#v-place").addEventListener("click", async () => {
    const capital = Math.round(Number($("#v-cap").value || 0) * 100);
    const pay_from = $("#v-payfrom").value;
    const err = (m) => { $("#v-err").innerHTML = `<div class="err" style="margin-bottom:8px">${esc(m)}</div>`; };
    if (!capital || capital < 100) return err("Minimum stake is $1.00.");
    const avail = pay_from === "deposit" ? S.user.deposit_balance : S.user.withdrawal_balance;
    if (capital > avail) return err(`Insufficient ${pay_from} balance (${money(avail)}).`);
    const btn = $("#v-place"); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Placing…';
    try {
      const d = await api("/virtual/bets/place", {
        method: "POST",
        body: { plan_id: plan.id, capital, pay_from, selections: sels.map((s) => ({ match_id: s.match.id, prediction: s.prediction })) },
      });
      st.selections = {};
      $("#modal-root").innerHTML = "";
      await refreshMe();
      toast(`Virtual bet placed · potential payout ${money(d.bet.expected_payout)}`);
      renderVirtualBar();
      await vLoad(true);
    } catch (e) {
      btn.disabled = false; btn.textContent = "Place virtual bet"; err(e.message);
    }
  });
}


/* ------------------------------- ADMIN: PAYMENTS / VIRTUAL / ANALYTICS ------------------------------- */

async function adminPayments() {
  try {
    const d = await api("/admin/payment-methods");
    if (S.admin?.tab !== "payments") return;
    const methods = d.methods || [];
    const section = (kind, title, hint) => {
      const list = methods.filter((m) => m.kind === kind);
      return `<div class="card" style="margin-bottom:13px">
        <div class="row between"><div><b>${title}</b><div class="tiny dim">${hint}</div></div><button class="btn sm" data-add-pm="${kind}">${icon("plus")} Add method</button></div>
        <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Name</th><th>Network</th><th>Address / details</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          ${list.map((m) => `<tr>
            <td><b>${esc(m.name)}</b></td><td>${esc(m.network)}</td>
            <td class="tiny" style="max-width:260px;word-break:break-all">${esc(m.address || "")}${m.details ? `<div class="dim">${esc(m.details)}</div>` : ""}</td>
            <td><span class="pill ${m.active ? "won" : "lost"}">${m.active ? "Active" : "Off"}</span></td>
            <td><button class="btn xs ghost" data-edit-pm="${m.id}">Edit</button> <button class="btn xs ghost" data-toggle-pm="${m.id}" data-active="${m.active}">${m.active ? "Disable" : "Enable"}</button> <button class="btn xs danger" data-del-pm="${m.id}">Delete</button></td>
          </tr>`).join("") || `<tr><td colspan="5" class="dim">No ${kind} methods yet.</td></tr>`}
        </tbody></table></div>
      </div>`;
    };
    $("#admin-content").innerHTML = section("deposit", "Deposit payment methods", "Crypto addresses shown to users on the Wallet page") + section("withdraw", "Withdrawal networks", "Networks users can select for crypto withdrawals");
    $$("[data-add-pm]").forEach((b) => b.addEventListener("click", () => paymentMethodModal(null, b.dataset.addPm)));
    $$("[data-edit-pm]").forEach((b) => b.addEventListener("click", () => paymentMethodModal(methods.find((m) => m.id === b.dataset.editPm), null)));
    $$("[data-toggle-pm]").forEach((b) => b.addEventListener("click", async () => {
      await api("/admin/payment-methods/" + b.dataset.togglePm, { method: "PATCH", body: { active: b.dataset.active !== "1" } });
      toast("Payment method updated"); adminPayments();
    }));
    $$("[data-del-pm]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Delete this payment method? Users will no longer see it.")) return;
      await api("/admin/payment-methods/" + b.dataset.delPm, { method: "DELETE" });
      toast("Deleted"); adminPayments();
    }));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

function paymentMethodModal(m, kind) {
  modal(`<div class="modal-head"><h3>${m ? "Edit" : "Add"} ${kind || m?.kind} method</h3><button data-close>${icon("x")}</button></div>
    <div class="field"><label class="label">Kind</label><select class="input" id="pm-kind"><option value="deposit" ${((m?.kind || kind) === "deposit") ? "selected" : ""}>Deposit method</option><option value="withdraw" ${((m?.kind || kind) === "withdraw") ? "selected" : ""}>Withdrawal network</option></select></div>
    <div class="field"><label class="label">Display name</label><input class="input" id="pm-name" value="${esc(m?.name || "")}" placeholder="USDT (TRC20)" /></div>
    <div class="field"><label class="label">Network</label><input class="input" id="pm-network" value="${esc(m?.network || "")}" placeholder="USDT TRC20" /></div>
    <div class="field"><label class="label">Deposit wallet address</label><input class="input" id="pm-address" value="${esc(m?.address || "")}" placeholder="Only needed for deposit methods" /></div>
    <div class="field"><label class="label">Instructions / details</label><input class="input" id="pm-details" value="${esc(m?.details || "")}" placeholder="Send only on this network" /></div>
    <div class="row between" style="padding:7px 0"><span class="small">Active</span><input type="checkbox" id="pm-active" ${m?.active !== 0 ? "checked" : ""} style="width:18px;height:18px;accent-color:#12d97c" /></div>
    <div class="field"><label class="label">Sort order</label><input class="input" id="pm-sort" type="number" value="${m?.sort_order || 0}" /></div>
    <button class="btn block" id="pm-save">Save method</button>`);
  $("#pm-save").addEventListener("click", async () => {
    const body = { kind: $("#pm-kind").value, name: $("#pm-name").value, network: $("#pm-network").value, address: $("#pm-address").value, details: $("#pm-details").value, active: $("#pm-active").checked, sort_order: Number($("#pm-sort").value) };
    try {
      if (m) await api("/admin/payment-methods/" + m.id, { method: "PATCH", body });
      else await api("/admin/payment-methods", { method: "POST", body });
      toast("Payment method saved"); $("#modal-root").innerHTML = ""; adminPayments(); S.config = null;
    } catch (e) { toast(e.message, "error"); }
  });
}

let adminVLeague = "";
async function adminVirtual() {
  try {
    const [ov, teams] = await Promise.all([
      api("/admin/virtual/overview"),
      api("/admin/virtual/teams" + (adminVLeague ? "?league=" + adminVLeague : "")),
    ]);
    if (S.admin?.tab !== "virtual") return;
    const list = (teams.teams || []).slice(0, 120);
    $("#admin-content").innerHTML = `
      <div class="stats" style="margin-bottom:13px">
        ${(ov.leagues || []).map((l) => `<div class="stat"><span>${esc(l.name)}</span><b>${l.teams}</b><small>${l.matches} matches · ${l.live} live</small></div>`).join("")}
      </div>
      <div class="row between" style="margin-bottom:10px;gap:8px;flex-wrap:wrap">
        <div class="row" style="gap:6px"><select class="input" id="av-league" style="width:auto"><option value="">All leagues</option>${(ov.leagues || []).map((l) => `<option value="${l.id}" ${adminVLeague === l.id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>
        <input class="input" id="av-search" placeholder="Search team…" style="width:200px" /></div>
        <div class="row" style="gap:6px"><button class="btn sm ghost" id="av-refresh">Run round & settle</button></div>
      </div>
      <div class="tiny dim" style="margin-bottom:7px">Showing ${list.length} of ${(teams.teams || []).length} teams. New rounds start every 3 minutes.</div>
      <div class="table-wrap"><table><thead><tr><th>Team</th><th>League</th><th>ATT</th><th>DEF</th><th>Form</th><th>P</th><th>Pts</th><th>Actions</th></tr></thead><tbody>
        ${list.map((t) => `<tr><td><div class="row" style="gap:6px"><span class="vlogo" style="background:${esc(t.color)}">${esc(t.short_name)}</span><b>${esc(t.name)}</b></div></td>
          <td class="tiny">${esc(t.league_id.toUpperCase())}</td><td>${t.attack}</td><td>${t.defense}</td><td class="tiny">${esc(t.form)}</td><td>${t.played}</td><td><b>${t.points}</b></td>
          <td><button class="btn xs ghost" data-vteam="${t.id}">Edit</button></td></tr>`).join("")}
      </tbody></table></div>`;
    $("#av-league").addEventListener("change", (e) => { adminVLeague = e.target.value; adminVirtual(); });
    $("#av-search").addEventListener("keydown", async (e) => {
      if (e.key !== "Enter") return;
      const q = e.target.value.trim();
      const r = await api("/admin/virtual/teams?search=" + encodeURIComponent(q));
      const found = r.teams || [];
      $(".table-wrap tbody", $("#admin-content")).innerHTML = found.map((t) => `<tr><td><div class="row" style="gap:6px"><span class="vlogo" style="background:${esc(t.color)}">${esc(t.short_name)}</span><b>${esc(t.name)}</b></div></td><td class="tiny">${esc(t.league_id)}</td><td>${t.attack}</td><td>${t.defense}</td><td class="tiny">${esc(t.form)}</td><td>${t.played}</td><td><b>${t.points}</b></td><td><button class="btn xs ghost" data-vteam="${t.id}">Edit</button></td></tr>`).join("");
      $$("[data-vteam]").forEach((b) => b.addEventListener("click", () => virtualTeamModal(found.find((x) => x.id === b.dataset.vteam))));
    });
    $("#av-refresh").addEventListener("click", async () => {
      try { const r = await api("/admin/virtual/refresh", { method: "POST" }); toast(`Round refreshed · ${r.settled || 0} bets settled`); adminVirtual(); } catch (e) { toast(e.message, "error"); }
    });
    $$("[data-vteam]").forEach((b) => b.addEventListener("click", () => virtualTeamModal((teams.teams || []).find((x) => x.id === b.dataset.vteam))));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

function virtualTeamModal(t) {
  if (!t) return;
  modal(`<div class="modal-head"><h3>Edit virtual team</h3><button data-close>${icon("x")}</button></div>
    <div class="row" style="gap:8px;margin-bottom:10px"><span class="vlogo lg" style="background:${esc(t.color)}">${esc(t.short_name)}</span><div><b>${esc(t.name)}</b><div class="tiny dim">${esc(t.league_id)} · ${t.played} played · ${t.points} pts</div></div></div>
    <div class="field"><label class="label">Team name</label><input class="input" id="vt-name" value="${esc(t.name)}" /></div>
    <div class="row" style="gap:8px"><div class="field" style="flex:1"><label class="label">Attack (50–99)</label><input class="input" id="vt-att" type="number" min="50" max="99" value="${t.attack}" /></div>
    <div class="field" style="flex:1"><label class="label">Defense (50–99)</label><input class="input" id="vt-def" type="number" min="50" max="99" value="${t.defense}" /></div></div>
    <div class="field"><label class="label">Colour</label><input class="input" id="vt-color" type="color" value="${esc(t.color)}" style="height:44px;padding:4px" /></div>
    <div class="row between" style="padding:7px 0"><span class="small">Active</span><input type="checkbox" id="vt-active" ${t.active ? "checked" : ""} style="width:18px;height:18px;accent-color:#12d97c" /></div>
    <button class="btn block" id="vt-save">Save team</button>`);
  $("#vt-save").addEventListener("click", async () => {
    try {
      await api("/admin/virtual/teams/" + t.id, { method: "PATCH", body: { name: $("#vt-name").value, attack: Number($("#vt-att").value), defense: Number($("#vt-def").value), color: $("#vt-color").value, active: $("#vt-active").checked } });
      toast("Virtual team updated"); $("#modal-root").innerHTML = ""; adminVirtual();
    } catch (e) { toast(e.message, "error"); }
  });
}

async function adminAnalytics(days = 30) {
  try {
    const d = await api("/admin/analytics?days=" + days);
    if (S.admin?.tab !== "analytics") return;
    const t = d.totals || {};
    const series = d.series || [];
    const maxMoney = Math.max(1, ...series.map((x) => Math.max(x.total_stake || 0, x.total_payouts || 0)));
    const maxSignup = Math.max(1, ...series.map((x) => x.signups || 0));
    $("#admin-content").innerHTML = `
      <div class="row between" style="margin-bottom:12px">
        <div class="tabs" style="margin:0">${[7, 30, 90].map((n) => `<button class="${days === n ? "active" : ""}" data-adays="${n}">${n} days</button>`).join("")}</div>
        <span class="tiny dim">Updated ${new Date().toLocaleTimeString("en-GB", { hour12: false })}</span>
      </div>
      <div class="stats">
        ${[
          ["Gross revenue", money(t.ggr), "staked − payouts", "lime"],
          ["Total staked", money(t.staked), `${t.bets} bets`, ""],
          ["Payouts", money(t.payouts), "winning bets", "green"],
          ["Deposits", money(t.deposits), `${t.depositors} depositors`, ""],
          ["Withdrawals", money(t.withdrawals), "paid out", ""],
          ["Users", t.users, `${t.new_users} new in range`, ""],
          ["Active users 7d", t.active_users_7d, `${t.bet_conversion}% have bet`, ""],
          ["Win rate", t.win_rate + "%", `${t.won} won / ${t.lost} lost`, ""],
        ].map(([label, val, sub, cls]) => `<div class="stat"><span>${label}</span><b class="${cls}">${val}</b><small>${sub}</small></div>`).join("")}
      </div>
      <div class="grid" style="grid-template-columns:1.4fr .6fr;margin-top:13px">
        <div class="card">
          <div class="row between"><b>Daily stakes vs payouts</b><span class="tiny dim">${days} days</span></div>
          <div class="chart" id="chart-money">${series.map((x) => `<div style="flex:1;display:flex;gap:2px;align-items:flex-end;height:100%"><div class="bar" style="height:${Math.round(((x.total_stake || 0) / maxMoney) * 100)}%" title="${x.date} staked ${money(x.total_stake)}"></div><div class="bar payout" style="height:${Math.round(((x.total_payouts || 0) / maxMoney) * 100)}%" title="${x.date} payouts ${money(x.total_payouts)}"></div></div>`).join("")}</div>
          <div class="legend"><span><i style="background:var(--green)"></i>Staked</span><span><i style="background:var(--blue)"></i>Payouts</span></div>
        </div>
        <div class="card">
          <b>Progress</b>
          <div class="kv"><span>Deposit conversion</span><b>${t.deposit_conversion}%</b></div>
          <div class="kv"><span>Bet conversion</span><b>${t.bet_conversion}%</b></div>
          <div class="kv"><span>ARPU (range)</span><b>${money(t.arpu)}</b></div>
          <div class="kv"><span>Avg stake</span><b>${money(t.avg_stake)}</b></div>
          <div class="kv"><span>Real / Virtual bets</span><b>${t.real_bets} / ${t.virtual_bets}</b></div>
          <div class="kv"><span>Open bets</span><b>${t.active_bets} + ${t.active_virtual_bets} virtual</b></div>
          <div class="kv"><span>Pending deposits</span><b>${t.pending_deposits} · ${money(t.pending_deposits_amount)}</b></div>
          <div class="kv"><span>Pending withdrawals</span><b>${t.pending_withdrawals} · ${money(t.pending_withdrawals_amount)}</b></div>
        </div>
      </div>
      <div class="grid" style="grid-template-columns:1.4fr .6fr;margin-top:13px">
        <div class="card">
          <div class="row between"><b>New users per day</b><span class="tiny dim">${t.users} total</span></div>
          <div class="chart" style="height:90px">${series.map((x) => `<div class="bar" style="height:${Math.round(((x.signups || 0) / maxSignup) * 100)}%" title="${x.date}: ${x.signups}"></div>`).join("")}</div>
        </div>
        <div class="card">
          <b>Infrastructure</b>
          <div class="kv"><span>API calls (range)</span><b>${d.infrastructure?.api_calls || 0}</b></div>
          <div class="kv"><span>Cached ESPN feeds</span><b>${d.infrastructure?.espn_cached_leagues_days || 0}</b></div>
          <div class="kv"><span>Support messages</span><b>${t.support_messages}</b></div>
          <div class="kv"><span>Unread support</span><b>${t.unread_support}</b></div>
        </div>
      </div>
      <div class="card" style="margin-top:13px"><b>Top users by stake</b>
        <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>User</th><th>Bets</th><th>Staked</th><th>Payouts</th></tr></thead><tbody>
          ${(d.top_users || []).map((u) => `<tr><td><b>${esc(u.name)}</b><div class="tiny dim">${esc(u.email)}</div></td><td>${u.bets}</td><td>${money(u.stake)}</td><td class="green">${money(u.payout)}</td></tr>`).join("") || `<tr><td colspan="4" class="dim">No betting activity in this range yet.</td></tr>`}
        </tbody></table></div>
      </div>`;
    $$("[data-adays]").forEach((b) => b.addEventListener("click", () => adminAnalytics(Number(b.dataset.adays))));
  } catch (e) { $("#admin-content").innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

/* ------------------------------- START ------------------------------- */
boot();
