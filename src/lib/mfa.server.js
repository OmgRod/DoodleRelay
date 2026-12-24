import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";

export const JWT_SECRET = process.env.JWT_SECRET || "doodlerelay-local-secret-change-in-production";

// ── Signed short-lived tokens (MFA challenges, email codes, passkey challenges) ──

export function signToken(payload, expiresIn = "5m") {
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

export function verifyToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(String(token), JWT_SECRET);
  } catch {
    return null;
  }
}

// ── TOTP (RFC 6238, SHA-1, 30s period, 6 digits) ──

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_PERIOD = 30;

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | BASE32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

export function totpCode(secret, step = Math.floor(Date.now() / 1000 / TOTP_PERIOD)) {
  const key = base32Decode(secret);
  const counter = Buffer.alloc(8);
  counter.writeUInt32BE(Math.floor(step / 0x100000000), 0);
  counter.writeUInt32BE(step >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 10 ** 6).padStart(6, "0");
}

export function verifyTotp(secret, code) {
  if (!secret) return false;
  const value = String(code || "").trim();
  if (!/^\d{6}$/.test(value)) return false;
  const step = Math.floor(Date.now() / 1000 / TOTP_PERIOD);
  for (let i = -1; i <= 1; i++) {
    if (totpCode(secret, step + i) === value) return true;
  }
  return false;
}

export function formatTotpSecret(secret) {
  return String(secret || "").replace(/(.{4})/g, "$1 ").trim();
}

export function totpUri({ secret, email }) {
  const label = encodeURIComponent(`Doodle Relay:${email || "account"}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent("Doodle Relay")}&algorithm=SHA1&digits=6&period=30`;
}

// ── Secret encryption at rest (AES-256-GCM keyed from JWT_SECRET) ──

const ENC_KEY = crypto.createHash("sha256").update(`${JWT_SECRET}:totp-secret`).digest();

export function encryptSecret(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", ENC_KEY, iv);
  const enc = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(".");
}

export function decryptSecret(payload) {
  try {
    const [ivB64, tagB64, dataB64] = String(payload || "").split(".");
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", ENC_KEY, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const out = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
    return out.toString("utf8");
  } catch {
    return null;
  }
}

// ── Email two-factor codes (active when SMTP or Resend is configured in .env) ──

function smtpConfigured() {
  return Boolean((process.env.SMTP_HOST || "").trim() && (process.env.SMTP_FROM || "").trim());
}

function resendConfigured() {
  return Boolean((process.env.RESEND_API_KEY || "").trim() && (process.env.EMAIL_FROM || process.env.MFA_EMAIL_FROM || "").trim());
}

export function emailTwoFactorConfigured() {
  return smtpConfigured() || resendConfigured();
}

export function sixDigitCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

export function hashCode(code) {
  return crypto.createHmac("sha256", JWT_SECRET).update(String(code)).digest("hex");
}

// Styled HTML email. All styles are inline and table-based so Gmail, Outlook and Apple Mail show it correctly.
// A plain-text version goes in the same message as the fallback.
function twoFactorEmailHtml(code) {
  const digits = String(code)
    .split("")
    .map(
      (digit) =>
        `<td style="padding:0 4px;"><span style="display:inline-block;width:44px;height:54px;line-height:54px;text-align:center;font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;color:#4f46e5;background-color:#eef2ff;border:1px solid #c7d2fe;border-radius:10px;">${digit}</span></td>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>Your Doodle Relay verification code</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f5fb;">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">Your Doodle Relay verification code is ${code}. It expires in 10 minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f5fb;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<tr><td style="padding:28px 32px 0 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:20px;font-weight:700;color:#111827;letter-spacing:-0.2px;">Doodle <span style="color:#4f46e5;">Relay</span></td>
</tr></table>
</td></tr>
<tr><td style="padding:24px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;font-weight:700;color:#111827;">Your verification code</h1>
<p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#4b5563;">Enter this code to finish signing in to your Doodle Relay account.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 24px auto;"><tr>${digits}</tr></table>
<p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#6b7280;">This code expires in <strong style="color:#374151;">10 minutes</strong>. Do not share it with anyone. Doodle Relay will never ask you for this code.</p>
</td></tr>
<tr><td style="padding:0 32px;"><div style="height:1px;background-color:#e5e7eb;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
<tr><td style="padding:20px 32px 28px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<p style="margin:0;font-size:13px;line-height:1.6;color:#9ca3af;">Did not ask for this code? You can safely ignore this email. Your account stays safe.</p>
</td></tr>
</table>
<p style="margin:16px 0 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#9ca3af;">Sent by Doodle Relay</p>
</td></tr>
</table>
</body>
</html>`;
}

async function deliverEmail({ to, subject, text, html, kind }) {
  const smtp = smtpConfigured();
  const resend = resendConfigured();
  const via = smtp ? "smtp" : resend ? "resend" : null;
  if (!via) {
    const message = "Email is not configured. Set SMTP_HOST and SMTP_FROM, or set RESEND_API_KEY and EMAIL_FROM.";
    console.error(`[email] ${kind} NOT sent to ${to}: ${message}`);
    throw new Error(message);
  }

  const from = smtp
    ? process.env.SMTP_FROM.trim()
    : (process.env.EMAIL_FROM || process.env.MFA_EMAIL_FROM || "").trim();
  console.log(`[email] sending ${kind} to ${to} via ${via}`);

  try {
    if (smtp) {
      const port = Number(process.env.SMTP_PORT || 587);
      const user = (process.env.SMTP_USER || "").trim();
      const pass = process.env.SMTP_PASS || "";
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST.trim(),
        port,
        secure: port === 465,
        ...(user ? { auth: { user, pass } } : {}),
      });
      const info = await transporter.sendMail({ from, to, subject, text, html });
      console.log(`[email] sent ${kind} to ${to} (id=${info?.messageId || "none"})`);
      return;
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Resend ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
    }
    const data = await res.json().catch(() => ({}));
    console.log(`[email] sent ${kind} to ${to} (id=${data?.id || "none"})`);
  } catch (err) {
    const detail = `${err?.code ? `${err.code}: ` : ""}${err?.message || "send failed"}`;
    console.error(`[email] FAILED ${kind} to ${to} via ${via}: ${detail}`);
    throw new Error(`Could not send the email (${detail.slice(0, 200)}).`, { cause: err });
  }
}

function simpleEmailHtml({ title, intro, bodyHtml, footer }) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;padding:0;background-color:#f4f5fb;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f5fb;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<tr><td style="padding:28px 32px 0 32px;font-size:20px;font-weight:700;color:#111827;">Doodle <span style="color:#4f46e5;">Relay</span></td></tr>
<tr><td style="padding:20px 32px 0 32px;">
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;font-weight:700;color:#111827;">${title}</h1>
<p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:#4b5563;">${intro}</p>
${bodyHtml}
</td></tr>
<tr><td style="padding:24px 32px 28px 32px;font-size:13px;line-height:1.6;color:#9ca3af;">${footer}</td></tr>
</table>
<p style="margin:16px 0 0 0;font-size:12px;color:#9ca3af;">Sent by Doodle Relay</p>
</td></tr></table>
</body>
</html>`;
}

export async function sendTwoFactorEmail(to, code) {
  const subject = "Your Doodle Relay verification code";
  const text = `Your Doodle Relay verification code is ${code}.\n\nIt expires in 10 minutes. Do not share it with anyone.\n\nIf you did not ask for this code, you can ignore this email.`;
  const html = twoFactorEmailHtml(code);
  await deliverEmail({ to, subject, text, html, kind: "2fa-code" });
}

export async function sendVerificationEmail(to, code) {
  const subject = "Verify your Doodle Relay email";
  const text = `Your Doodle Relay verification code is ${code}.\n\nIt expires in 10 minutes. If you did not create an account, you can ignore this email.`;
  const bodyHtml = `<p style="margin:0 0 20px 0;font-size:32px;font-weight:700;letter-spacing:8px;color:#4f46e5;font-family:'Courier New',Courier,monospace;">${code}</p>
<p style="margin:0;font-size:14px;line-height:1.6;color:#6b7280;">This code expires in <strong>10 minutes</strong>. Do not share it with anyone.</p>`;
  const html = simpleEmailHtml({
    title: "Verify your email",
    intro: "Enter this code to finish creating your Doodle Relay account.",
    bodyHtml,
    footer: "If you did not create an account, you can safely ignore this email.",
  });
  await deliverEmail({ to, subject, text, html, kind: "verification" });
}

export async function sendPasswordResetEmail(to, resetUrl) {
  const subject = "Reset your Doodle Relay password";
  const text = `Use this link to reset your Doodle Relay password: ${resetUrl}\n\nThis link expires in 1 hour. If you did not ask to reset your password, you can ignore this email.`;
  const bodyHtml = `<p style="margin:0 0 24px 0;"><a href="${resetUrl}" style="display:inline-block;padding:14px 24px;border-radius:999px;background-color:#4f46e5;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">Reset password</a></p>
<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#6b7280;">Or copy this link into your browser:</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#4f46e5;word-break:break-all;">${resetUrl}</p>
<p style="margin:16px 0 0 0;font-size:14px;line-height:1.6;color:#6b7280;">This link expires in <strong>1 hour</strong>.</p>`;
  const html = simpleEmailHtml({
    title: "Reset your password",
    intro: "We received a request to reset your Doodle Relay password.",
    bodyHtml,
    footer: "If you did not ask to reset your password, you can safely ignore this email.",
  });
  await deliverEmail({ to, subject, text, html, kind: "password-reset" });
}
