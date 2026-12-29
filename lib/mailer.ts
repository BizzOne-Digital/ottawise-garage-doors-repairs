import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * SMTP email notifications. Configure with SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS,
 * plus NOTIFY_EMAIL (recipient) and MAIL_FROM (sender). For Gmail, use an App Password.
 * Returns "not-configured" when SMTP is not set up, so form submissions still save.
 */
export function mailConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.NOTIFY_EMAIL);
}

let transporter: Transporter | null = null;
function getTransport() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // The visitor waits for the send, so do not hang on a slow mail server.
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });
  }
  return transporter;
}

export const escapeHtml = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Strips CR/LF so user input can never inject email headers. */
const oneLine = (v: string) => v.replace(/[\r\n]+/g, " ").slice(0, 200);

export type MailRow = [string, string];
export type MailStatus = "sent" | "failed" | "not-configured";

const table = (rows: MailRow[]) => `<table cellpadding="8" style="border-collapse:collapse;width:100%;font-size:14px">
        ${rows.map(([k, v]) => `<tr><td style="border:1px solid #E6E1D9;background:#F3EDE3;font-weight:bold;width:35%;vertical-align:top">${escapeHtml(k)}</td><td style="border:1px solid #E6E1D9;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`).join("")}
      </table>`;

/** Emails the business about a new request. */
export async function sendNotification(opts: { subject: string; rows: MailRow[]; replyTo?: string }): Promise<MailStatus> {
  if (!mailConfigured()) return "not-configured";
  const html = `
    <div style="font-family:Arial,sans-serif;color:#102331;max-width:600px">
      <h2 style="margin:0 0 12px">${escapeHtml(opts.subject)}</h2>
      ${table(opts.rows)}
      <p style="font-size:12px;color:#414854;margin-top:16px">Sent from the website. Manage this request in the admin dashboard.</p>
    </div>`;
  const text = opts.rows.map(([k, v]) => `${k}: ${v}`).join("\n");
  try {
    await getTransport().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: process.env.NOTIFY_EMAIL,
      replyTo: opts.replyTo ? oneLine(opts.replyTo) : undefined,
      subject: oneLine(opts.subject),
      text,
      html,
    });
    return "sent";
  } catch (e) {
    console.error("[mailer] send failed:", (e as Error).message);
    return "failed";
  }
}

/** Tells the customer their request arrived. Replies go to the business inbox. */
export async function sendConfirmation(opts: {
  to: string; name: string; label: string; note?: string; rows: MailRow[];
  business: { name: string; phone: string; email: string; website: string };
}): Promise<MailStatus> {
  if (!mailConfigured()) return "not-configured";
  const { business: b } = opts;
  const greeting = opts.name ? `Hi ${opts.name},` : "Hello,";
  const intro = `Thank you for contacting ${b.name}. We have received your ${opts.label} and our team will contact you shortly.`;
  const help = `Need to change something or need help sooner? Call us at ${b.phone} or reply to this email.`;
  const ignore = "If you did not submit this request, you can ignore this email.";
  const p = (t: string) => `<p style="font-size:15px;line-height:1.5;margin:0 0 14px">${escapeHtml(t)}</p>`;
  const html = `
    <div style="font-family:Arial,sans-serif;color:#102331;max-width:600px">
      ${p(greeting)}${p(intro)}${opts.note ? p(opts.note) : ""}
      ${table(opts.rows)}
      <div style="height:16px"></div>
      ${p(help)}
      <p style="font-size:15px;margin:0">${escapeHtml(b.name)}<br>${escapeHtml(b.phone)}<br><a href="${escapeHtml(b.website)}" style="color:#102331">${escapeHtml(b.website)}</a></p>
      <p style="font-size:12px;color:#414854;margin-top:16px">${escapeHtml(ignore)}</p>
    </div>`;
  const text = [greeting, intro, opts.note, opts.rows.map(([k, v]) => `${k}: ${v}`).join("\n"), help, `${b.name}\n${b.phone}\n${b.website}`, ignore].filter(Boolean).join("\n\n");
  try {
    await getTransport().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: opts.to,
      replyTo: process.env.NOTIFY_EMAIL,
      subject: oneLine(`We received your ${opts.label} - ${b.name}`),
      text,
      html,
      headers: { "Auto-Submitted": "auto-replied" },
    });
    return "sent";
  } catch (e) {
    console.error("[mailer] confirmation failed:", (e as Error).message);
    return "failed";
  }
}
