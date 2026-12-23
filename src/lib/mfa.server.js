import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";

// NEXTAUTH_SECRET is the old name kept in the env file: use it as a fallback so it still does something.
export const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "doodlerelay-local-secret-change-in-production";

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

export async function sendTwoFactorEmail(to, code) {
  const subject = "Your Doodle Relay verification code";
  const text = `Your Doodle Relay verification code is ${code}.\n\nIt expires in 10 minutes. If you did not ask for this code, you can ignore this email.`;

  if (smtpConfigured()) {
    const port = Number(process.env.SMTP_PORT || 587);
    const user = (process.env.SMTP_USER || "").trim();
    const pass = process.env.SMTP_PASS || "";
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST.trim(),
      port,
      secure: port === 465,
      ...(user ? { auth: { user, pass } } : {}),
    });
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM.trim(),
        to,
        subject,
        text,
      });
    } catch (err) {
      throw new Error(`Could not send the email code (${err.message || "SMTP error"}).`);
    }
    return;
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || process.env.MFA_EMAIL_FROM;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Could not send the email code (${res.status}${detail ? `: ${detail.slice(0, 120)}` : ""}).`);
  }
}
