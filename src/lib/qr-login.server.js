// Short-lived in-memory QR sign-in requests for the retro site.
// The retro page shows a QR code. A phone opens /qr-login?token=... on the
// main site and approves it while signed in. The retro page polls for approval
// and receives its session cookie. Requests expire after 3 minutes and can be
// approved only once.

import crypto from "node:crypto";
import QRCode from "qrcode";

const QR_LOGIN_TTL_MS = 3 * 60 * 1000;
const QR_LOGIN_MAX_ENTRIES = 500;

/** @type {Map<string, { id: string, status: "pending" | "approved", userId: string | null, createdAt: number, expiresAt: number, png: Buffer }>} */
const requests = new Map();

function prune() {
  const now = Date.now();
  for (const [id, item] of requests) {
    if (item.expiresAt <= now || item.status === "approved") requests.delete(id);
  }
  while (requests.size >= QR_LOGIN_MAX_ENTRIES) {
    const oldest = requests.keys().next().value;
    if (!oldest) break;
    requests.delete(oldest);
  }
}

export async function createQrLogin(origin) {
  prune();
  const id = crypto.randomBytes(24).toString("hex");
  const url = `${origin.replace(/\/+$/, "")}/qr-login?token=${id}`;
  const png = await QRCode.toBuffer(url, { width: 280, margin: 2, errorCorrectionLevel: "M" });
  const now = Date.now();
  requests.set(id, {
    id,
    status: "pending",
    userId: null,
    createdAt: now,
    expiresAt: now + QR_LOGIN_TTL_MS,
    png,
  });
  return {
    id,
    url,
    image: `/api/base44/auth/qr-login/${id}.png`,
    expires_in: Math.floor(QR_LOGIN_TTL_MS / 1000),
  };
}

export function getQrLogin(id) {
  const item = requests.get(String(id || ""));
  if (!item) return null;
  if (item.expiresAt <= Date.now()) {
    requests.delete(item.id);
    return null;
  }
  return item;
}

export function getQrLoginImage(id) {
  const item = getQrLogin(id);
  return item ? item.png : null;
}

export function approveQrLogin(id, userId) {
  const item = getQrLogin(id);
  if (!item) return { ok: false, error: "This sign-in request expired. Refresh the QR code and try again." };
  if (item.status === "approved") {
    if (item.userId === userId) return { ok: true };
    return { ok: false, error: "This sign-in request was already used." };
  }
  item.status = "approved";
  item.userId = userId;
  return { ok: true };
}

// Returns the approved user id once and removes the request so it cannot be
// reused. Returns null while it is still pending or expired.
export function claimQrLogin(id) {
  const item = getQrLogin(id);
  if (!item) return null;
  if (item.status !== "approved" || !item.userId) return null;
  requests.delete(item.id);
  return item.userId;
}
