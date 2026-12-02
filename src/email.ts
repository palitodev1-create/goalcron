import type { Env } from "./types";
import { getSetting } from "./db";

export type EmailResult = { ok: boolean; error?: string; provider?: string };

const TEMPLATE = (title: string, body: string, cta?: { label: string; url: string }) => `
<!doctype html><html><body style="margin:0;background:#060a08;font-family:Arial,Helvetica,sans-serif;color:#e9f5ee">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
  <div style="display:flex;align-items:center;gap:10px;padding-bottom:18px;border-bottom:1px solid #1d2b22">
    <div style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#12d97c,#067a45);text-align:center;line-height:40px;font-weight:900;color:#04120a;font-size:20px">G</div>
    <div>
      <div style="font-size:20px;font-weight:900;letter-spacing:.5px">GoalCron</div>
      <div style="font-size:11px;color:#7f9c8b">Bet On Every Goal, Live.</div>
    </div>
  </div>
  <h2 style="font-size:19px;margin:24px 0 10px">${title}</h2>
  <div style="font-size:14px;line-height:1.7;color:#c7dbcf">${body}</div>
  ${cta ? `<div style="margin:26px 0"><a href="${cta.url}" style="display:inline-block;background:#12d97c;color:#04120a;text-decoration:none;font-weight:800;padding:13px 22px;border-radius:10px">${cta.label}</a></div>` : ""}
  <div style="margin-top:28px;padding-top:16px;border-top:1px solid #1d2b22;font-size:11px;color:#6e8a7a">
    GoalCron · Bet On Every Goal, Live. · This is an automated message, please do not reply.
  </div>
</div></body></html>`;

export async function sendEmail(
  env: Env,
  to: string,
  subject: string,
  bodyHtml: string,
  opts: { title?: string; cta?: { label: string; url: string }; text?: string } = {},
): Promise<EmailResult> {
  if ((await getSetting(env, "email_enabled")) !== "1") return { ok: false, error: "Email disabled in settings" };
  const from = (await getSetting(env, "email_from")) || env.EMAIL_FROM || "noreply@goalcron.com";
  const html = TEMPLATE(opts.title || subject, bodyHtml, opts.cta);
  const brevo = (await getSetting(env, "brevo_api_key")) || env.BREVO_API_KEY || "";
  const resend = env.EMAIL_API_KEY || "";
  const provider = brevo ? "brevo" : resend ? "resend" : "";
  if (!provider) return { ok: false, error: "No email provider configured (add a Brevo API key in Admin → Settings)" };

  try {
    let res: Response;
    if (provider === "brevo") {
      res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": brevo, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          sender: { name: "GoalCron", email: from },
          to: [{ email: to }],
          subject,
          htmlContent: html,
          textContent: opts.text || bodyHtml.replace(/<[^>]+>/g, " "),
        }),
      });
    } else {
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${resend}`, "content-type": "application/json" },
        body: JSON.stringify({ from: `GoalCron <${from}>`, to: [to], subject, html }),
      });
    }
    if (!res.ok) {
      const t = await res.text();
      return { ok: false, error: `${provider} ${res.status}: ${t.slice(0, 300)}`, provider };
    }
    return { ok: true, provider };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e), provider };
  }
}

export function verificationEmail(code: string, name: string) {
  return {
    subject: `Your GoalCron verification code: ${code}`,
    title: "Verify your GoalCron account",
    html: `<p>Hi ${name},</p><p>Your 6-digit verification code is:</p>
      <div style="font-size:32px;letter-spacing:8px;font-weight:900;color:#12d97c;padding:14px 0">${code}</div>
      <p>The code expires in 10 minutes. If you did not create a GoalCron account, ignore this email.</p>`,
  };
}
