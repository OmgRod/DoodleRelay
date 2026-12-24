import crypto from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { appendResponseHeader } from "@tanstack/react-start/server";
import { getPrisma } from "@/lib/prisma.server";
import { createClientFromRequest } from "@base44/sdk";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { hasProfanity } from "@/lib/profanity";
import QRCode from "qrcode";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { COSEALG } from "@simplewebauthn/server/helpers";
import {
  JWT_SECRET,
  signToken,
  verifyToken,
  generateTotpSecret,
  verifyTotp,
  formatTotpSecret,
  totpUri,
  encryptSecret,
  decryptSecret,
  emailTwoFactorConfigured,
  sixDigitCode,
  hashCode,
  sendTwoFactorEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
} from "@/lib/mfa.server";
import { startOAuthSignIn, readOAuthToken, clearAuthJsCookies, secureCookieHeader } from "@/lib/authjs.server";
import { tokenFromRequest, buildSessionCookie, clearSessionCookie } from "@/lib/session-cookie";
import { isOfficialRoom } from "../../../../../shims/sdk/actors.js";
import { isOwnerEmail } from "@/lib/admin.server";
import { createQrLogin, getQrLogin, getQrLoginImage, claimQrLogin } from "@/lib/qr-login.server";
import {
  ALL_ITEMS,
  AFFILIATE_MAX,
  AFFILIATE_REWARD,
  REWARD_RATES,
  SOLO_STREAK_CAP,
  computeRewardBreakdown,
  levelProgress,
  normalizeEquipped,
  pointMultiplierForXp,
  isItemOwned,
  keyFromItemId,
} from "@/lib/progression";
import { PRIVACY_VERSION, TERMS_VERSION, legalStatus } from "@/lib/legal";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Admins are users with the admin role, plus accounts listed in ADMIN_EMAILS.
function isAdminAccount(user) {
  return Boolean(user) && (user.role === "admin" || isOwnerEmail(user.email));
}

// Profile visibility: "public", "friends" (mutual follows), or "private".
function profileVisibilityOf(user) {
  const value = user?.profileVisibility;
  if (value === "public" || value === "friends" || value === "private") return value;
  return user?.isProfilePublic === false ? "private" : "public";
}

// Helper: extract the token from the Bearer header or the session cookie.
function bearerToken(request) {
  return tokenFromRequest(request);
}

// Helper: verify session token and return user
async function getSessionUser(request) {
  const token = tokenFromRequest(request);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = await getPrisma();
    const session = await db.Session.findUnique({
      where: { token },
      include: { user: true },
    });
    if (!session) {
      console.warn(`[auth] session not found for user ${payload.userId}`);
      return null;
    }
    if (session.expiresAt < new Date()) {
      console.warn(`[auth] session expired for user ${payload.userId}`);
      return null;
    }
    if (session.user?.role === "banned") {
      console.warn(`[auth] banned user ${session.user.id} tried to use a session`);
      return null;
    }
    return session.user;
  } catch (err) {
    console.warn(`[auth] session check failed: ${err.name}: ${err.message}`);
    return null;
  }
}

// Helper: create session token for user
async function createSession(user, request) {
  const db = await getPrisma();
  const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: "30d" });
  await db.Session.create({
    data: {
      userId: user.id,
      token,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      userAgent: request.headers.get("user-agent") || undefined,
      ip: request.headers.get("x-forwarded-for") || undefined,
    },
  });
  // Also store the token in an HttpOnly cookie for the retro ES5 client.
  appendResponseHeader("set-cookie", buildSessionCookie(token, request));
  return token;
}

// Helper: JSON response
function json(data, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

function errorResponse(message, status = 400) {
  return json({ error: message }, status);
}

function getPublicOrigin(request) {
  if (process.env.PUBLIC_URL) {
    return process.env.PUBLIC_URL.replace(/\/+$/, "");
  }
  const url = new URL(request.url);
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();

  let cfScheme = "";
  try {
    const visitor = JSON.parse(request.headers.get("cf-visitor") || "{}");
    if (visitor && typeof visitor.scheme === "string") cfScheme = visitor.scheme;
  } catch { /* ignore */ }
  const proto = cfScheme || forwardedProto || url.protocol.replace(":", "");
  const host = forwardedHost || url.host;
  return `${proto}://${host}`;
}

const AFFILIATE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function requestIpHash(request) {
  const forwarded = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const real = (request.headers.get("x-real-ip") || "").trim();
  const ip = forwarded || real;
  if (!ip) return null;
  return crypto.createHash("sha256").update(`${ip}:${JWT_SECRET}`).digest("hex");
}

async function generateAffiliateCode(db) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const bytes = crypto.randomBytes(8);
    let code = "";
    for (let i = 0; i < 8; i++) code += AFFILIATE_CODE_ALPHABET[bytes[i] % AFFILIATE_CODE_ALPHABET.length];
    const clash = await db.User.findUnique({ where: { affiliateCode: code }, select: { id: true } });
    if (!clash) return code;
  }
  return `A${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

async function ensureAffiliateCode(db, user) {
  if (user.affiliateCode) return user.affiliateCode;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = await generateAffiliateCode(db);
    try {
      await db.User.update({ where: { id: user.id }, data: { affiliateCode: code } });
      return code;
    } catch (err) {
      if (err?.code !== "P2002") throw err;
    }
  }
  throw new Error("Could not create an affiliate code");
}

async function attachAffiliateReferral(db, user, rawRef) {
  const code = String(rawRef || "").trim().toUpperCase().slice(0, 32);
  if (!code) return;
  const referrer = await db.User.findUnique({
    where: { affiliateCode: code },
    select: { id: true, email: true },
  });
  if (!referrer || referrer.id === user.id) return;
  if (String(referrer.email || "").toLowerCase() === String(user.email || "").toLowerCase()) return;
  const existing = await db.AffiliateReferral.findUnique({ where: { referredUserId: user.id } });
  if (existing) return;
  try {
    await db.AffiliateReferral.create({ data: { referrerId: referrer.id, referredUserId: user.id } });
  } catch { /* duplicate or invalid referral: signup still works */ }
}

async function applyAffiliateReward(db, user) {
  const referral = await db.AffiliateReferral.findUnique({
    where: { referredUserId: user.id },
    include: { referrer: true },
  });
  if (!referral || referral.status !== "pending") return null;
  const reject = async (reason) => {
    await db.AffiliateReferral.update({
      where: { id: referral.id },
      data: { status: "rejected", reason },
    }).catch(() => {});
    return { rewarded: false, reason };
  };
  const referrer = referral.referrer;
  if (!referrer) return reject("referrer_missing");
  if (referrer.id === user.id) return reject("self_referral");
  if (String(referrer.email || "").toLowerCase() === String(user.email || "").toLowerCase()) {
    return reject("same_email");
  }
  if (user.signupIpHash && referrer.signupIpHash && user.signupIpHash === referrer.signupIpHash) {
    return reject("same_network");
  }
  try {
    const result = await db.$transaction(async (tx) => {
      const fresh = await tx.AffiliateReferral.findUnique({ where: { id: referral.id } });
      if (!fresh || fresh.status !== "pending") return null;
      const rewardedCount = await tx.AffiliateReferral.count({
        where: { referrerId: referrer.id, status: "rewarded" },
      });
      if (rewardedCount >= AFFILIATE_MAX) return { rejected: "limit_reached" };
      await tx.User.update({
        where: { id: referrer.id },
        data: {
          xp: { increment: AFFILIATE_REWARD.xp },
          points: { increment: AFFILIATE_REWARD.points },
        },
      });
      await tx.User.update({
        where: { id: user.id },
        data: {
          xp: { increment: AFFILIATE_REWARD.xp },
          points: { increment: AFFILIATE_REWARD.points },
        },
      });
      await tx.AffiliateReferral.update({
        where: { id: referral.id },
        data: {
          status: "rewarded",
          xpAwarded: AFFILIATE_REWARD.xp,
          pointsAwarded: AFFILIATE_REWARD.points,
          rewarded_at: new Date(),
        },
      });
      return { rewarded: true };
    });
    if (result?.rejected) return reject(result.rejected);
    return result?.rewarded
      ? { rewarded: true, xp: AFFILIATE_REWARD.xp, points: AFFILIATE_REWARD.points }
      : null;
  } catch (err) {
    console.error("[affiliate] reward error:", err);
    return null;
  }
}

// A provider is offered only when both its client id and secret are filled in.
function oauthConfigured(provider) {
  const key = provider.toUpperCase();
  return Boolean(
    (process.env[`${key}_CLIENT_ID`] || "").trim() && (process.env[`${key}_CLIENT_SECRET`] || "").trim(),
  );
}

function rpFromRequest(request) {
  const origin = getPublicOrigin(request);
  let rpID = "localhost";
  try { rpID = new URL(origin).hostname; } catch { /* keep localhost */ }
  return { origin, rpID };
}

function parseTransports(raw) {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// The second factors this account has turned on.
async function mfaMethodsFor(db, user) {
  if (!user) return [];
  const [totp, passkeys] = await Promise.all([
    db.TotpCredential.findFirst({ where: { userId: user.id, verified: true } }),
    db.PasskeyCredential.count({ where: { userId: user.id } }),
  ]);
  const methods = [];
  if (totp) methods.push("totp");
  if (passkeys > 0) methods.push("passkey");
  if (user.emailMfaEnabled && emailTwoFactorConfigured()) methods.push("email");
  return methods;
}

// Delete a user and their personal records.
async function deleteUserAccount(db, userId) {
  const doodles = await db.Doodle.findMany({
    where: { created_by_id: userId },
    select: { id: true },
  });
  if (doodles.length) {
    await db.DoodleLike.deleteMany({ where: { doodleId: { in: doodles.map((d) => d.id) } } });
  }
  await db.DoodleLike.deleteMany({ where: { userId } });
  await db.Doodle.deleteMany({ where: { created_by_id: userId } });
  await db.GameRecord.deleteMany({ where: { created_by_id: userId } });
  await db.User.delete({ where: { id: userId } });
}

// Password (or code) sign-in: a session when no second factor is on, otherwise a challenge.
async function createLoginResult(db, user, request) {
  const methods = await mfaMethodsFor(db, user);
  if (methods.length) {
    return {
      mfa_required: true,
      mfa_methods: methods,
      challenge_token: signToken({ purpose: "mfa", userId: user.id, methods }, "5m"),
    };
  }
  const token = await createSession(user, request);
  return { access_token: token, user: { id: user.id, email: user.email } };
}

export const Route = createFileRoute("/api/base44/auth/$")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const path = String(params._splat || "");
        const user = await getSessionUser(request);

        if (path === "legal") {
          return json({ termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
        }

        if (path === "me") {
          if (!user) return json({ user: null }, 401);
          const db = await getPrisma();
          await db.User.update({ where: { id: user.id }, data: { lastSeen: new Date() } }).catch(() => {});
          let permissions = user.permissions;
          if (typeof permissions === "string") {
            try { permissions = JSON.parse(permissions); } catch { /* ignore */ }
          }
          const [oauthAccounts, unlocks] = await Promise.all([
            db.OAuthAccount.findMany({
              where: { userId: user.id },
              select: { provider: true, email: true },
            }),
            db.UserUnlock.findMany({ where: { userId: user.id }, select: { itemId: true } }),
          ]);
          return json({
            user: {
              id: user.id,
              email: user.email,
              full_name: user.full_name,
              bio: user.bio || "",
              profileImage: user.profileImage || "",
              isProfilePublic: user.isProfilePublic ?? true,
              profileVisibility: profileVisibilityOf(user),
              showDoodles: user.showDoodles ?? true,
              showStats: user.showStats ?? true,
              likesPublic: user.likesPublic ?? true,
              xp: user.xp || 0,
              level: levelProgress(user.xp || 0).level,
              points: user.points || 0,
              crowns: user.crowns || 0,
              levelProgress: levelProgress(user.xp || 0),
              equipped: normalizeEquipped(user),
              ownedIds: unlocks.map((u) => u.itemId),
              termsAcceptedVersion: user.termsAcceptedVersion ? user.termsAcceptedVersion.toISOString() : null,
              privacyAcceptedVersion: user.privacyAcceptedVersion ? user.privacyAcceptedVersion.toISOString() : null,
              legal: legalStatus(user),
              hasPassword: !!user.passwordHash,
              linkedProviders: oauthAccounts.map((a) => a.provider),
              role: user.role,
              permissions,
              isOwner: isOwnerEmail(user.email),
              twoFactor: {
                totp: !!(await db.TotpCredential.findFirst({ where: { userId: user.id, verified: true } })),
                passkeys: await db.PasskeyCredential.count({ where: { userId: user.id } }),
                email: !!user.emailMfaEnabled && emailTwoFactorConfigured(),
              },
              emailTwoFactorAvailable: emailTwoFactorConfigured(),
            },
          });
        }

        if (path === "affiliate") {
          if (!user) return errorResponse("Unauthorized", 401);
          const db = await getPrisma();
          const code = await ensureAffiliateCode(db, user);
          const [referrals, rewardedCount] = await Promise.all([
            db.AffiliateReferral.findMany({
              where: { referrerId: user.id },
              include: { referred: { select: { full_name: true } } },
              orderBy: { created_at: "desc" },
              take: 25,
            }),
            db.AffiliateReferral.count({ where: { referrerId: user.id, status: "rewarded" } }),
          ]);
          const rewarded = referrals.filter((row) => row.status === "rewarded");
          return json({
            code,
            link: `${getPublicOrigin(request)}/register?ref=${encodeURIComponent(code)}`,
            max: AFFILIATE_MAX,
            reward: AFFILIATE_REWARD,
            rewardedCount,
            pendingCount: referrals.filter((row) => row.status === "pending").length,
            slotsLeft: Math.max(0, AFFILIATE_MAX - rewardedCount),
            totalEarnedXp: rewarded.reduce((sum, row) => sum + (row.xpAwarded || 0), 0),
            totalEarnedPoints: rewarded.reduce((sum, row) => sum + (row.pointsAwarded || 0), 0),
            referrals: referrals.map((row) => ({
              id: row.id,
              name: row.referred?.full_name || "Friend",
              status: row.status,
              created_at: row.created_at,
              rewarded_at: row.rewarded_at,
            })),
          });
        }

        if (path === "providers") {
          return json({
            google: oauthConfigured("google"),
            github: oauthConfigured("github"),
            discord: oauthConfigured("discord"),
          });
        }

        // ── QR sign-in (retro site) ──
        if (path.startsWith("qr-login/") && path.endsWith(".png")) {
          const id = path.slice("qr-login/".length, -".png".length);
          const png = getQrLoginImage(id);
          if (!png) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
          return new Response(png, {
            headers: { "content-type": "image/png", "cache-control": "no-store" },
          });
        }

        if (path.startsWith("qr-login/")) {
          const id = path.slice("qr-login/".length);
          const item = getQrLogin(id);
          if (!item) return json({ status: "expired" });
          if (item.status !== "approved") return json({ status: "pending" });
          const userId = claimQrLogin(id);
          if (!userId) return json({ status: "expired" });
          const db = await getPrisma();
          const qrUser = await db.User.findUnique({ where: { id: userId } });
          if (!qrUser || qrUser.role === "banned") {
            return json({ status: "expired", error: "This account cannot sign in." });
          }
          // The phone session already passed any MFA, so issue the retro session directly.
          const token = await createSession(qrUser, request);
          return json({ status: "approved", access_token: token, user: { id: qrUser.id, email: qrUser.email } });
        }

        if (path === "mfa-challenge") {
          const url = new URL(request.url);
          const token = url.searchParams.get("token") || "";
          const payload = verifyToken(token);
          if (!payload || payload.purpose !== "mfa") return errorResponse("Sign in expired. Try again.", 401);
          return json({
            mfa_required: true,
            mfa_methods: Array.isArray(payload.methods) ? payload.methods : [],
            challenge_token: token,
          });
        }

        if (path === "mfa-status") {
          if (!user) return errorResponse("Unauthorized", 401);
          const db = await getPrisma();
          const [totp, passkeys] = await Promise.all([
            db.TotpCredential.findFirst({ where: { userId: user.id, verified: true } }),
            db.PasskeyCredential.findMany({ where: { userId: user.id }, orderBy: { created_at: "desc" } }),
          ]);
          return json({
            hasPassword: !!user.passwordHash,
            totpEnabled: !!totp,
            emailEnabled: !!user.emailMfaEnabled && emailTwoFactorConfigured(),
            emailConfigured: emailTwoFactorConfigured(),
            passkeys: passkeys.map((p) => ({
              id: p.id,
              name: p.name || "Passkey",
              created_at: p.created_at,
            })),
          });
        }

        if (path === "admin-reports") {
          if (!isAdminAccount(user)) return errorResponse("Forbidden", 403);
          const db = await getPrisma();
          const reports = await db.Report.findMany({
            orderBy: { created_at: "desc" },
            take: 100,
          });
          return json({ reports });
        }

        if (path.startsWith("explore-doodles")) {
          const url = new URL(request.url);
          const q = (url.searchParams.get("q") || "").trim().toLowerCase();
          const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10) || 0);
          const limit = Math.min(30, Math.max(1, parseInt(url.searchParams.get("limit") || "30", 10) || 30));
          const showHidden = url.searchParams.get("show_hidden") === "1";
          const db = await getPrisma();
          const user = await getSessionUser(request);
          const where = {};
          const adminView = showHidden && isAdminAccount(user);
          if (!adminView) {
            where.hidden = false;
            where.visibility = "public";
          } else {
            where.visibility = { not: "ai_only" };
          }
          const raw = await db.Doodle.findMany({ where, orderBy: { created_date: "desc" }, take: 200 });
          let filtered = raw;
          if (q) {
            filtered = raw.filter(
              (d) =>
                (d.prompt || "").toLowerCase().includes(q) ||
                (d.player_name || "").toLowerCase().includes(q),
            );
          }
          const pageItems = filtered.slice(offset, offset + limit + 1);
          const hasMore = pageItems.length > limit;
          const shown = pageItems.slice(0, limit);
          const ids = shown.map((d) => d.id);
          const likes = ids.length
            ? await db.DoodleLike.findMany({ where: { doodleId: { in: ids } } })
            : [];
          const countMap = {};
          const likedSet = new Set();
          for (const l of likes) {
            countMap[l.doodleId] = (countMap[l.doodleId] || 0) + 1;
            if (user && l.userId === user.id) likedSet.add(l.doodleId);
          }
          return json({
            hasMore,
            doodles: shown.map((d) => ({
              ...d,
              strokes:
                typeof d.strokes === "string"
                  ? (() => {
                      try { return JSON.parse(d.strokes); } catch { return []; }
                    })()
                  : d.strokes,
              likeCount: countMap[d.id] || 0,
              liked: likedSet.has(d.id),
            })),
          });
        }

        if (path.startsWith("doodle-likes-")) {
          const doodleId = path.slice("doodle-likes-".length);
          const db = await getPrisma();
          const doodle = await db.Doodle.findUnique({ where: { id: doodleId } });
          if (!doodle) {
            const showcase = await db.ShowcaseDoodle.findUnique({ where: { id: doodleId } });
            if (!showcase) return errorResponse("Doodle not found", 404);
          } else if (
            (doodle.visibility === "private" || doodle.visibility === "ai_only") &&
            (!user || (user.id !== doodle.created_by_id && !isAdminAccount(user)))
          ) {
            return errorResponse("Doodle not found", 404);
          }
          const likes = await db.DoodleLike.findMany({ where: { doodleId } });
          return json({
            count: likes.length,
            liked: !!(user && likes.some((l) => l.userId === user.id)),
          });
        }

        if (path === "progression") {
          if (!user) return errorResponse("Unauthorized", 401);
          const db = await getPrisma();
          const rewards = await db.MatchReward.findMany({
            where: { userId: user.id },
            orderBy: { created_at: "desc" },
            take: 30,
          });
          return json({
            xp: user.xp || 0,
            points: user.points || 0,
            crowns: user.crowns || 0,
            levelProgress: levelProgress(user.xp || 0),
            equipped: normalizeEquipped(user),
            rewards: rewards.map((r) => ({
              id: r.id,
              roomCode: r.roomCode,
              xp: r.xp,
              points: r.points,
              crowns: r.crowns,
              breakdown: r.breakdown,
              created_at: r.created_at,
            })),
          });
        }

        if (path === "liked-doodles") {
          if (!user) return errorResponse("Unauthorized", 401);
          const db = await getPrisma();
          const likes = await db.DoodleLike.findMany({
            where: { userId: user.id },
            orderBy: { created_at: "desc" },
            take: 200,
          });
          const ids = likes.map((l) => l.doodleId);
          if (!ids.length) return json({ doodles: [] });
          const [doodles, showcases] = await Promise.all([
            db.Doodle.findMany({ where: { id: { in: ids } } }),
            db.ShowcaseDoodle.findMany({ where: { id: { in: ids } } }),
          ]);
          const byId = new Map(doodles.map((d) => [d.id, d]));
          for (const s of showcases) if (!byId.has(s.id)) byId.set(s.id, s);
          const admin = isAdminAccount(user);
          const items = [];
          for (const like of likes) {
            const d = byId.get(like.doodleId);
            if (!d || d.hidden) continue;
            if (d.visibility === "ai_only") continue;
            if (d.visibility === "private" && d.created_by_id !== user.id && !admin) continue;
            items.push({
              id: d.id,
              created_by_id: d.created_by_id || null,
              prompt: d.prompt,
              guess: d.guess || null,
              strokes:
                typeof d.strokes === "string"
                  ? (() => { try { return JSON.parse(d.strokes); } catch { return []; } })()
                  : d.strokes,
              ar: d.ar || 4 / 3,
              created_date: d.created_date,
              room_code: d.room_code || null,
              player_name: d.player_name || null,
              visibility: d.visibility || "public",
              liked_at: like.created_at,
            });
          }
          return json({ doodles: items });
        }

        if (path.startsWith("solo-doodle")) {
          const url = new URL(request.url);
          const style = url.searchParams.get("style") || "any";
          const exclude = url.searchParams.get("exclude") || "";
          const aiBase = process.env.AI_BASE_URL || "http://127.0.0.1:7865";
          try {
            const res = await fetch(
              `${aiBase}/cache/random-doodle?style=${encodeURIComponent(style)}&exclude=${encodeURIComponent(exclude)}`,
              { signal: AbortSignal.timeout(4000) },
            );
            if (!res.ok) return errorResponse("No solo doodle available", 502);
            const data = await res.json();
            const paths = Array.isArray(data.paths) ? data.paths : [];
            const width = Number(data.width) || 232;
            const height = Number(data.height) || 216;
            const strokes = paths.map((path) => ({
              c: Number(path.color) || 0,
              s: path.radius === 3 ? 2 : 1,
              p: (path.points || []).flatMap((pt) => [pt[0] / width, pt[1] / height]),
            }));
            return json({
              prompt: String(data.prompt || ""),
              strokes,
              ar: width / height,
            });
          } catch {
            return errorResponse("Solo mode is unavailable right now", 502);
          }
        }

        if (path.startsWith("search-users")) {
          const url = new URL(request.url);
          const q = (url.searchParams.get("q") || "").trim();
          if (!q) return json({ users: [] });
          const db = await getPrisma();
          const users = await db.User.findMany({
            where: {
              full_name: { contains: q, mode: "insensitive" },
              role: { not: "banned" },
            },
            select: {
              id: true,
              full_name: true,
              profileImage: true,
              isProfilePublic: true,
              profileVisibility: true,
              lastSeen: true,
            },
            orderBy: { full_name: "asc" },
            take: 20,
          });
          const now = Date.now();
          return json({
            users: users.map((u) => ({
              id: u.id,
              full_name: u.full_name || "Player",
              profileImage: u.profileImage || "",
              profileVisibility: profileVisibilityOf(u),
              isOnline: !!(u.lastSeen && now - new Date(u.lastSeen).getTime() < 90_000),
            })),
          });
        }

        if (path.startsWith("profile-")) {
          const targetId = path.slice("profile-".length);
          if (!targetId) return errorResponse("Missing user id", 400);
          const db = await getPrisma();
          const target = await db.User.findUnique({ where: { id: targetId } });
          if (!target) return errorResponse("Profile not found", 404);
          const isOwnProfile = !!user && user.id === target.id;
          const isAdmin = isAdminAccount(user);
          let isFollowing = false;
          let isFollowedBy = false;
          let isFriend = false;
          if (user && user.id !== target.id) {
            const [f1, f2] = await Promise.all([
              db.Follow.findUnique({ where: { followerId_followingId: { followerId: user.id, followingId: target.id } } }),
              db.Follow.findUnique({ where: { followerId_followingId: { followerId: target.id, followingId: user.id } } }),
            ]);
            isFollowing = !!f1;
            isFollowedBy = !!f2;
            isFriend = !!(f1 && f2);
          }
          const visibility = profileVisibilityOf(target);
          const canView = isOwnProfile || isAdmin || visibility === "public" || (visibility === "friends" && isFriend);
          if (!canView) {
            const isOnline = !!(target.lastSeen && Date.now() - new Date(target.lastSeen).getTime() < 90_000);
            return json({
              profile: {
                id: target.id,
                full_name: target.full_name || "Player",
                profileImage: target.profileImage || "",
                created_date: target.created_date,
                isProfilePublic: visibility === "public",
                profileVisibility: visibility,
                canView: false,
                isOnline,
                isFollowing,
                isFollowedBy,
                isFriend,
                doodles: [],
                gamesCount: 0,
                roundsCount: 0,
              },
            });
          }
          const canSeeAll = isOwnProfile || isAdmin;
          const doodleWhere = { created_by_id: target.id, NOT: { visibility: "ai_only" } };
          if (!canSeeAll) {
            doodleWhere.visibility = "public";
            doodleWhere.hidden = false;
          }
          const [rawDoodles, games] = await Promise.all([
            target.showDoodles || isOwnProfile
              ? db.Doodle.findMany({
                  where: doodleWhere,
                  orderBy: { created_date: "desc" },
                  take: 30,
                })
              : Promise.resolve([]),
            target.showStats
              ? db.GameRecord.findMany({
                  where: { created_by_id: target.id },
                  orderBy: { created_date: "desc" },
                  take: 60,
                })
              : Promise.resolve([]),
          ]);
          const doodles = rawDoodles.map((d) => ({
            ...d,
            strokes: typeof d.strokes === "string" ? (() => { try { return JSON.parse(d.strokes); } catch { return []; } })() : d.strokes,
          }));
          const isOnline = !!(target.lastSeen && Date.now() - new Date(target.lastSeen).getTime() < 90_000);
          return json({
            profile: {
              id: target.id,
              full_name: target.full_name || "Player",
              bio: target.bio || "",
              profileImage: target.profileImage || "",
              created_date: target.created_date,
              isProfilePublic: visibility === "public",
              profileVisibility: visibility,
              canView: true,
              showDoodles: target.showDoodles ?? true,
              showStats: target.showStats ?? true,
              xp: target.xp || 0,
              points: target.points || 0,
              crowns: target.crowns || 0,
              level: levelProgress(target.xp || 0).level,
              levelProgress: levelProgress(target.xp || 0),
              equipped: normalizeEquipped(target),
              isOnline,
              isFollowing,
              isFollowedBy,
              isFriend,
              doodles,
              gamesCount: games.length,
              roundsCount: games.reduce((sum, g) => sum + (Number(g.rounds) || 0), 0),
            },
          });
        }

        if (path === "friends") {
          if (!user) return errorResponse("Unauthorized", 401);
          const db = await getPrisma();
          await db.User.update({ where: { id: user.id }, data: { lastSeen: new Date() } }).catch(() => {});
          const [following, followers, invites] = await Promise.all([
            db.Follow.findMany({ where: { followerId: user.id }, include: { following: true } }),
            db.Follow.findMany({ where: { followingId: user.id }, select: { followerId: true } }),
            db.GameInvite.findMany({
              where: {
                toUserId: user.id,
                created_at: { gte: new Date(Date.now() - 10 * 60 * 1000) },
              },
              include: { fromUser: { select: { id: true, full_name: true } } },
              orderBy: { created_at: "desc" },
              take: 10,
            }),
          ]);
          const followerSet = new Set(followers.map((f) => f.followerId));
          const now = Date.now();
          const friends = following
            .filter((f) => followerSet.has(f.followingId))
            .map((f) => ({
              id: f.following.id,
              full_name: f.following.full_name || "Player",
              profileImage: f.following.profileImage || "",
              isOnline: !!(f.following.lastSeen && now - new Date(f.following.lastSeen).getTime() < 90_000),
            }));
          return json({
            friends,
            invites: invites.map((inv) => ({
              id: inv.id,
              roomCode: inv.roomCode,
              fromName: inv.fromUser?.full_name || "Friend",
              fromUserId: inv.fromUserId,
            })),
          });
        }

        if (path.startsWith("mcp/consent-info")) {
          const url = new URL(request.url);
          const ctx = url.searchParams.get("ctx");
          if (!ctx) return errorResponse("Missing ctx", 400);
          return json({
            authenticated: !!user,
            login_path: "/login",
            client_name: "Local AI client",
            app_name: "DoodleRelay",
            tools: [],
          });
        }

        // ── OAuth2 Start: /api/base44/auth/oauth-<provider> (Auth.js core) ──
        if (path.startsWith("oauth-") && path !== "oauth-complete" && !path.startsWith("oauth-callback-")) {
          const provider = path.slice("oauth-".length).toLowerCase();
          if (!["google", "github", "discord"].includes(provider) || !oauthConfigured(provider)) {
            return errorResponse("OAuth provider not configured", 400);
          }
          const url = new URL(request.url);
          let returnTo = url.searchParams.get("returnTo") || "/";
          if (!returnTo.startsWith("/") || returnTo.startsWith("//")) returnTo = "/";
          const linkToken = url.searchParams.get("linkToken") || "";
          let linkUserId = null;
          if (linkToken) {
            try {
              const payload = jwt.verify(linkToken, JWT_SECRET);
              if (payload?.userId) linkUserId = payload.userId;
            } catch { /* ignore a bad link token and sign in normally */ }
          } else if (returnTo.startsWith("/retro") && (await getSessionUser(request))) {
            // Linking from the cookie-based retro client: the session cookie names the account.
            linkUserId = (await getSessionUser(request)).id;
          }
          const publicOrigin = getPublicOrigin(request);
          const completionUrl = `${publicOrigin}/api/base44/auth/oauth-complete`;
          try {
            const started = await startOAuthSignIn(provider, publicOrigin, completionUrl);
            if (!started) return errorResponse("OAuth provider not configured", 400);
            const headers = new Headers();
            headers.set("Location", started.location);
            headers.set("Cache-Control", "no-store");
            for (const cookie of started.cookies) appendResponseHeader("set-cookie", cookie);
            const secure = secureCookieHeader(publicOrigin);
            appendResponseHeader(
              "set-cookie",
              `oauth_return=${encodeURIComponent(returnTo)}; Path=/api/base44/auth/oauth-complete; Max-Age=900; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
            );
            if (linkUserId) {
              const linkJwt = signToken({ purpose: "oauth-link", userId: linkUserId }, "15m");
              appendResponseHeader(
                "set-cookie",
                `oauth_link=${encodeURIComponent(linkJwt)}; Path=/api/base44/auth/oauth-complete; Max-Age=900; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
              );
            }
            return new Response(null, { status: 302, headers });
          } catch (err) {
            console.error(`[oauth:${provider}] start error:`, err);
            return Response.redirect(
              `${publicOrigin}/login?error=${encodeURIComponent(`Unable to sign in with ${provider}`)}`,
              302,
            );
          }
        }

        // ── OAuth finish: /api/base44/auth/oauth-complete (called back by Auth.js) ──
        if (path === "oauth-complete") {
          const url = new URL(request.url);
          let returnTo = url.searchParams.get("returnTo") || "";
          if (!returnTo) {
            const returnMatch = (request.headers.get("cookie") || "").match(/(?:^|;\s*)oauth_return=([^;]+)/);
            if (returnMatch) {
              try { returnTo = decodeURIComponent(returnMatch[1]); } catch { returnTo = ""; }
            }
          }
          if (!returnTo.startsWith("/") || returnTo.startsWith("//")) returnTo = "/";
          const publicOrigin = getPublicOrigin(request);
          const secure = secureCookieHeader(publicOrigin);

          const failHeaders = () => {
            const headers = new Headers();
            headers.set("Location", `${publicOrigin}/login?error=${encodeURIComponent("Unable to sign in with that provider")}`);
            headers.set("Cache-Control", "no-store");
            for (const cookie of clearAuthJsCookies(publicOrigin)) headers.append("Set-Cookie", cookie);
            headers.append(
              "Set-Cookie",
              `oauth_link=; Path=/api/base44/auth/oauth-complete; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
            );
            headers.append(
              "Set-Cookie",
              `oauth_return=; Path=/api/base44/auth/oauth-complete; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
            );
            return headers;
          };

          const token = await readOAuthToken(request, publicOrigin);
          const provider = String(token?.oauthProvider || "").toLowerCase();
          const providerAccountId = String(token?.oauthProviderAccountId || "");
          const accessToken = String(token?.oauthAccessToken || "");
          const email = String(token?.oauthEmail || "").trim();
          const fullName = String(token?.oauthName || "").trim() || email.split("@")[0] || "Player";
          if (!token || !["google", "github", "discord"].includes(provider) || !providerAccountId || !email) {
            const cookieNames = (request.headers.get("cookie") || "")
              .split(";")
              .map((part) => part.trim().split("=")[0])
              .filter(Boolean);
            console.warn(
              `[oauth] complete missing data: token=${!!token} provider=${provider || "none"} accountId=${!!providerAccountId} email=${!!email} cookies=${cookieNames.join(",") || "none"}`,
            );
            return new Response(null, { status: 302, headers: failHeaders() });
          }

          let linkUserId = null;
          const cookieHeader = request.headers.get("cookie") || "";
          const linkMatch = cookieHeader.match(/(?:^|;\s*)oauth_link=([^;]+)/);
          if (linkMatch) {
            const payload = verifyToken(decodeURIComponent(linkMatch[1]));
            if (payload?.purpose === "oauth-link" && payload.userId) linkUserId = payload.userId;
          }

          try {
            const db = await getPrisma();
            const oauthAccount = await db.OAuthAccount.findFirst({
              where: { provider, providerAccountId },
              include: { user: true },
            });

            const headersFor = (location) => {
              const headers = new Headers();
              headers.set("Location", location);
              headers.set("Cache-Control", "no-store");
              for (const cookie of clearAuthJsCookies(publicOrigin)) headers.append("Set-Cookie", cookie);
              headers.append(
                "Set-Cookie",
                `oauth_link=; Path=/api/base44/auth/oauth-complete; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
              );
              headers.append(
                "Set-Cookie",
                `oauth_return=; Path=/api/base44/auth/oauth-complete; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
              );
              return headers;
            };

            if (linkUserId && oauthAccount && oauthAccount.userId !== linkUserId) {
              return new Response(null, {
                status: 302,
                headers: headersFor(`${publicOrigin}/login?error=${encodeURIComponent("That provider is already linked to another account")}`),
              });
            }

            let dbUser = linkUserId
              ? await db.User.findUnique({ where: { id: linkUserId } })
              : oauthAccount?.user || (await db.User.findUnique({ where: { email } }));
            if (!dbUser) {
              dbUser = await db.User.create({
                data: {
                  email,
                  full_name: hasProfanity(fullName) ? "Player" : fullName,
                  permissions: "[]",
                  role: "user",
                },
              });
            }

            if (!oauthAccount) {
              await db.OAuthAccount.create({
                data: {
                  userId: dbUser.id,
                  provider,
                  providerAccountId,
                  email,
                  access_token: accessToken,
                },
              });
            } else if (accessToken) {
              await db.OAuthAccount.update({
                where: { id: oauthAccount.id },
                data: { access_token: accessToken, email },
              }).catch(() => {});
            }

            if (dbUser.role === "banned") {
              return new Response(null, {
                status: 302,
                headers: headersFor(`${publicOrigin}/login?error=${encodeURIComponent("This account has been banned.")}`),
              });
            }

            const loginResult = await createLoginResult(db, dbUser, request);
            // The retro client stores its session in a cookie and returns straight to its own pages.
            if (loginResult.access_token && returnTo.startsWith("/retro")) {
              const headers = headersFor(`${publicOrigin}${returnTo}`);
              headers.append("Set-Cookie", buildSessionCookie(loginResult.access_token, request));
              return new Response(null, { status: 302, headers });
            }
            const dest = new URL("/login", publicOrigin);
            if (loginResult.access_token) dest.searchParams.set("oauth_token", loginResult.access_token);
            else dest.searchParams.set("mfa_challenge", loginResult.challenge_token);
            dest.searchParams.set("returnTo", returnTo);
            return new Response(null, { status: 302, headers: headersFor(dest.toString()) });
          } catch (err) {
            console.error(`[oauth:${provider}] complete error:`, err);
            return new Response(null, { status: 302, headers: failHeaders() });
          }
        }

        // ── Notifications ──
        if (path === "notifications") {
          if (!user) return errorResponse("Unauthorized", 401);
          const db = await getPrisma();
          const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
          const [invites, notifications, unread] = await Promise.all([
            db.GameInvite.findMany({
              where: {
                toUserId: user.id,
                created_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
              },
              include: { fromUser: { select: { id: true, full_name: true, profileImage: true } } },
              orderBy: { created_at: "desc" },
              take: 20,
            }),
            db.notification.findMany({
              where: { userId: user.id, created_at: { gte: since } },
              include: { actor: { select: { id: true, full_name: true, profileImage: true } } },
              orderBy: { created_at: "desc" },
              take: 40,
            }),
            db.notification.count({
              where: { userId: user.id, read: false, created_at: { gte: since } },
            }),
          ]);
          return json({
            invites: invites.map((inv) => ({
              id: inv.id,
              roomCode: inv.roomCode,
              fromName: inv.fromUser?.full_name || "Friend",
              fromUserId: inv.fromUserId,
              fromProfileImage: inv.fromUser?.profileImage,
              created_at: inv.created_at,
            })),
            notifications: notifications.map((n) => ({
              id: n.id,
              type: n.type,
              refId: n.refId,
              read: n.read,
              created_at: n.created_at,
              actorId: n.actorId,
              actorName: n.actor?.full_name || "Someone",
              actorProfileImage: n.actor?.profileImage || "",
            })),
            unread,
          });
        }

        return errorResponse("Not found", 404);
      },

      POST: async ({ request, params }) => {
        const path = String(params._splat || "");
        const db = await getPrisma();
        const body = await request.json().catch(() => ({}));

        if (path === "legal-accept") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const updated = await db.User.update({
            where: { id: user.id },
            data: {
              termsAcceptedVersion: new Date(TERMS_VERSION),
              privacyAcceptedVersion: new Date(PRIVACY_VERSION),
            },
          });
          return json({
            ok: true,
            termsAcceptedVersion: updated.termsAcceptedVersion?.toISOString() || TERMS_VERSION,
            privacyAcceptedVersion: updated.privacyAcceptedVersion?.toISOString() || PRIVACY_VERSION,
            legal: legalStatus(updated),
          });
        }

        if (path === "legal-decline") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          await deleteUserAccount(db, user.id);
          return json({ ok: true });
        }

        // ── Register ──
        if (path === "register") {
          const email = String(body.email || "").trim().toLowerCase();
          const password = String(body.password || "");
          if (!email || !password) return errorResponse("Email and password required");
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return errorResponse("Enter a valid email address");
          if (password.length < 8) return errorResponse("Password must be at least 8 characters");

          const passwordHash = await bcrypt.hash(password, 12);
          const rawName = email.split("@")[0];
          const ipHash = requestIpHash(request);
          const existing = await db.User.findUnique({ where: { email }, include: { emails: true } });
          let user;
          if (existing) {
            const verified = (existing.emails || []).some((e) => e.verified);
            if (verified) return errorResponse("Email already registered", 409);
            user = await db.User.update({
              where: { id: existing.id },
              data: {
                passwordHash,
                full_name: hasProfanity(rawName) ? "Player" : rawName,
                affiliateCode: existing.affiliateCode || (await generateAffiliateCode(db)),
                signupIpHash: existing.signupIpHash || ipHash,
              },
            });
            if (!(existing.emails || []).some((e) => e.email === email)) {
              await db.UserEmail.create({
                data: { userId: user.id, email, isPrimary: true, verified: false },
              });
            }
          } else {
            user = await db.User.create({
              data: {
                email,
                passwordHash,
                full_name: hasProfanity(rawName) ? "Player" : rawName,
                permissions: "[]",
                role: "user",
                affiliateCode: await generateAffiliateCode(db),
                signupIpHash: ipHash,
              },
            });
            await db.UserEmail.create({
              data: { userId: user.id, email, isPrimary: true, verified: false },
            });
          }

          await attachAffiliateReferral(db, user, body.ref);

          const code = sixDigitCode();
          await db.AuthToken.deleteMany({ where: { email, purpose: "register" } });
          await db.AuthToken.create({
            data: {
              email,
              purpose: "register",
              codeHash: hashCode(code),
              expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            },
          });

          try {
            await sendVerificationEmail(email, code);
          } catch (err) {
            await db.AuthToken.deleteMany({ where: { email, purpose: "register" } }).catch(() => {});
            if (!existing) await db.User.delete({ where: { id: user.id } }).catch(() => {});
            console.error(`[auth] register failed to send verification email to ${email}: ${err.message}`);
            return errorResponse(err.message || "Could not send the verification email", 502);
          }
          console.log(`[auth] verification email sent to ${email}`);
          return json({ ok: true, verification_required: true });
        }

        // ── Verify registration email code ──
        if (path === "verify-otp") {
          const email = String(body.email || "").trim().toLowerCase();
          const code = String(body.otpCode || body.code || "").trim();
          if (!email || !/^\d{6}$/.test(code)) {
            return errorResponse("That code didn't work. Check it, or get a new one.", 400);
          }
          const user = await db.User.findUnique({ where: { email } });
          if (!user) return errorResponse("That code didn't work. Check it, or get a new one.", 400);
          if (user.role === "banned") return errorResponse("This account has been banned.", 403);

          const record = await db.AuthToken.findFirst({
            where: { email, purpose: "register", expiresAt: { gt: new Date() } },
            orderBy: { created_at: "desc" },
          });
          if (!record || record.attempts >= 5) {
            return errorResponse("That code has expired. Request a new one.", 400);
          }
          if (record.codeHash !== hashCode(code)) {
            await db.AuthToken.update({
              where: { id: record.id },
              data: { attempts: { increment: 1 } },
            });
            return errorResponse("That code didn't work. Check it, or get a new one.", 400);
          }

          await db.AuthToken.deleteMany({ where: { email, purpose: "register" } });
          await db.UserEmail.updateMany({ where: { email }, data: { verified: true } });
          await db.User.update({ where: { id: user.id }, data: { email_verified: new Date() } });
          const affiliateReward = await applyAffiliateReward(db, user);
          console.log(`[auth] email verified for ${email}`);
          return json({ ...(await createLoginResult(db, user, request)), affiliateReward });
        }

        // ── Start QR sign-in (retro site) ──
        if (path === "qr-login/start") {
          try {
            const result = await createQrLogin(getPublicOrigin(request));
            return json(result);
          } catch (err) {
            console.error("[qr-login] start failed:", err.message);
            return errorResponse("Could not create a QR code.", 500);
          }
        }

        // ── Login ──
        if (path === "login") {
          const { email, password } = body;
          if (!email || !password) return errorResponse("Email and password required");

          const user = await db.User.findUnique({ where: { email } });
          if (!user) return errorResponse("Invalid email or password", 401);

          const valid = await bcrypt.compare(password, user.passwordHash || "");
          if (!valid) return errorResponse("Invalid email or password", 401);
          if (user.role === "banned") return errorResponse("This account has been banned.", 403);

          return json(await createLoginResult(db, user, request));
        }

        // ── Logout ──
        if (path === "logout") {
          const token = tokenFromRequest(request);
          if (token) {
            await db.Session.deleteMany({ where: { token } }).catch(() => {});
          }
          appendResponseHeader("set-cookie", clearSessionCookie(request));
          return json({ ok: true });
        }

        // ── Email code request ──
        if (path === "email-code/request") {
          const { email } = body;
          if (!email) return errorResponse("Email required");
          // In production, send an email. For local dev, just accept any email.
          return json({ ok: true });
        }

        // ── Email code verify ──
        if (path === "email-code/verify") {
          const { email, code } = body;
          if (!email || !code) return errorResponse("Email and code required");
          // In production, verify the code. For local dev, accept any 6-digit code.
          if (!/^\d{6}$/.test(code)) return errorResponse("Invalid code", 400);

          let user = await db.User.findUnique({ where: { email } });
          if (!user) {
            const rawName = email.split("@")[0];
            user = await db.User.create({
              data: {
                email,
                full_name: hasProfanity(rawName) ? "Player" : rawName,
                permissions: "[]",
                role: "user",
              },
            });
            await db.UserEmail.create({
              data: { userId: user.id, email, isPrimary: true, verified: true },
            });
          }

          if (user.role === "banned") return errorResponse("This account has been banned.", 403);
          return json(await createLoginResult(db, user, request));
        }

        // ── Resend OTP ──
        if (path === "resend-otp") {
          const email = String(body.email || "").trim().toLowerCase();
          if (!email) return errorResponse("Email required");
          const user = await db.User.findUnique({ where: { email } });
          if (!user) return json({ ok: true });

          const code = sixDigitCode();
          await db.AuthToken.deleteMany({ where: { email, purpose: "register" } });
          await db.AuthToken.create({
            data: {
              email,
              purpose: "register",
              codeHash: hashCode(code),
              expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            },
          });
          try {
            await sendVerificationEmail(email, code);
          } catch (err) {
            console.error(`[auth] resend verification failed for ${email}: ${err.message}`);
            return errorResponse(err.message || "Could not send the verification email", 502);
          }
          console.log(`[auth] verification code resent to ${email}`);
          return json({ ok: true });
        }

        // ── Password reset request ──
        if (path === "reset-password-request") {
          const email = String(body.email || "").trim().toLowerCase();
          if (!email) return json({ ok: true });
          const user = await db.User.findUnique({ where: { email } });
          if (!user) {
            console.log(`[auth] password reset requested for unknown email: ${email}`);
            return json({ ok: true }); // Don't reveal if email exists
          }

          const rawToken = crypto.randomBytes(32).toString("hex");
          await db.AuthToken.deleteMany({ where: { email, purpose: "reset" } });
          await db.AuthToken.create({
            data: {
              email,
              purpose: "reset",
              tokenHash: hashCode(rawToken),
              expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            },
          });

          const resetUrl = `${getPublicOrigin(request)}/reset-password?token=${rawToken}`;
          try {
            await sendPasswordResetEmail(email, resetUrl);
          } catch (err) {
            console.error(`[auth] password reset email failed for ${email}: ${err.message}`);
            return errorResponse(err.message || "Could not send the reset email", 502);
          }
          console.log(`[auth] password reset email sent to ${email}`);
          return json({ ok: true });
        }

        // ── Password reset ──
        if (path === "reset-password") {
          const { resetToken, newPassword } = body;
          if (!resetToken || !newPassword) return errorResponse("Missing token or password");
          if (String(newPassword).length < 8) return errorResponse("Password must be at least 8 characters");

          const record = await db.AuthToken.findFirst({
            where: { purpose: "reset", tokenHash: hashCode(String(resetToken)), expiresAt: { gt: new Date() } },
          });
          if (!record) {
            return errorResponse("That reset link is invalid or has expired. Request a new one.", 400);
          }
          const user = await db.User.findUnique({ where: { email: record.email } });
          if (!user) {
            return errorResponse("That reset link is invalid or has expired. Request a new one.", 400);
          }

          const passwordHash = await bcrypt.hash(String(newPassword), 12);
          await db.User.update({ where: { id: user.id }, data: { passwordHash } });
          await db.Session.deleteMany({ where: { userId: user.id } });
          await db.AuthToken.deleteMany({ where: { email: user.email, purpose: "reset" } });
          console.log(`[auth] password reset completed for ${user.email}`);
          return json({ ok: true });
        }

        // ── Update profile & privacy settings ──
        if (path === "update-profile") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          if (
            (typeof body.full_name === "string" && hasProfanity(body.full_name)) ||
            (typeof body.bio === "string" && hasProfanity(body.bio))
          ) {
            return errorResponse("Please keep your name and bio clean - remove offensive words.");
          }
          const data = {};
          if (typeof body.full_name === "string") data.full_name = body.full_name.trim().slice(0, 60);
          if (typeof body.bio === "string") data.bio = body.bio.trim().slice(0, 300);
          if (typeof body.profileImage === "string") data.profileImage = body.profileImage.slice(0, 100000);
          if (typeof body.profileVisibility === "string" && ["public", "friends", "private"].includes(body.profileVisibility)) {
            data.profileVisibility = body.profileVisibility;
            data.isProfilePublic = body.profileVisibility === "public";
          } else if (typeof body.isProfilePublic === "boolean") {
            data.isProfilePublic = body.isProfilePublic;
            data.profileVisibility = body.isProfilePublic ? "public" : "private";
          }
          if (typeof body.showDoodles === "boolean") data.showDoodles = body.showDoodles;
          if (typeof body.showStats === "boolean") data.showStats = body.showStats;
          if (typeof body.likesPublic === "boolean") data.likesPublic = body.likesPublic;
          const updated = await db.User.update({ where: { id: user.id }, data });
          if (data.likesPublic === false) {
            // Likes are private now: remove the like notifications this user caused.
            await db.notification
              .deleteMany({ where: { actorId: user.id, type: "like" } })
              .catch(() => {});
          }
          return json({ ok: true, user: { id: updated.id, full_name: updated.full_name, bio: updated.bio, profileImage: updated.profileImage } });
        }

        // ── Match rewards (XP & Points) ──
        if (path === "game-reward") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const roomCode = String(body.roomCode || "").slice(0, 40);
          const matchId = String(body.matchId || "").slice(0, 80);
          if (!roomCode || !matchId) return errorResponse("Missing match reference", 400);
          const refId = `${roomCode}:${matchId}`;
          const existing = await db.MatchReward.findUnique({
            where: { userId_refId: { userId: user.id, refId } },
          });
          if (existing) {
            return json({
              ok: true,
              alreadyClaimed: true,
              xpGain: 0,
              pointsGain: 0,
              crownsGain: 0,
              breakdown: [],
              xp: user.xp || 0,
              points: user.points || 0,
              crowns: user.crowns || 0,
              levelProgress: levelProgress(user.xp || 0),
            });
          }
          const now = new Date();
          const last = user.lastDailyBonus ? new Date(user.lastDailyBonus) : null;
          const sameDay = !!last && last.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
          const dailyFirst = !sameDay;
          const multiplier = pointMultiplierForXp(user.xp || 0);
          const crownsGain = body.crown && Number(body.crown) > 0 ? 1 : 0;
          const counts = {
            prompts: body.counts?.prompts,
            drawings: body.counts?.drawings,
            promptIntact: body.counts?.promptIntact,
            votes: body.counts?.votes,
          };
          const scorePoints = Math.max(0, Math.min(1000, Math.trunc(Number(body.scorePoints) || 0)));
          const reward = computeRewardBreakdown(counts, {
            dailyFirst,
            multiplier,
            crowns: crownsGain,
            scorePoints,
          });
          const updated = await db.$transaction(async (tx) => {
            const saved = await tx.MatchReward.create({
              data: {
                userId: user.id,
                roomCode,
                refId,
                xp: reward.xp,
                points: reward.points,
                crowns: reward.crowns,
                breakdown: reward.rows,
              },
            });
            void saved;
            return tx.User.update({
              where: { id: user.id },
              data: {
                xp: { increment: reward.xp },
                points: { increment: reward.points },
                crowns: { increment: reward.crowns },
                ...(dailyFirst ? { lastDailyBonus: now } : {}),
              },
            });
          });
          return json({
            ok: true,
            xpGain: reward.xp,
            pointsGain: reward.points,
            crownsGain: reward.crowns,
            multiplier,
            dailyFirst,
            breakdown: reward.rows,
            xp: updated.xp,
            points: updated.points,
            crowns: updated.crowns,
            levelProgress: levelProgress(updated.xp),
          });
        }

        // ── Solo endless streak reward ──
        if (path === "solo-reward") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          if (!body.correct) return json({ ok: true, xpGain: 0, pointsGain: 0, breakdown: [] });
          const partial = Boolean(body.partial);
          const streak = Math.max(1, Math.min(SOLO_STREAK_CAP, Math.trunc(Number(body.streak) || 1)));
          const fullXp = REWARD_RATES.solo_correct.xp + REWARD_RATES.solo_streak.xp * (streak - 1);
          const fullPoints = REWARD_RATES.solo_correct.points + REWARD_RATES.solo_streak.points * (streak - 1);
          const xpGain = partial ? Math.max(1, Math.ceil(fullXp * 0.5)) : fullXp;
          const pointsGain = partial ? Math.max(1, Math.ceil(fullPoints * 0.5)) : fullPoints;
          const updated = await db.User.update({
            where: { id: user.id },
            data: { xp: { increment: xpGain }, points: { increment: pointsGain } },
          });
          return json({
            ok: true,
            partial,
            xpGain,
            pointsGain,
            xp: updated.xp,
            points: updated.points,
            levelProgress: levelProgress(updated.xp),
          });
        }

        // ── Points shop: buy an item ──
        if (path === "shop-buy") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const itemId = String(body.itemId || "");
          const item = ALL_ITEMS[itemId];
          if (!item || item.source !== "shop" || !item.price) return errorResponse("That item is not for sale", 400);
          const owned = await db.UserUnlock.findUnique({
            where: { userId_itemId: { userId: user.id, itemId } },
          });
          if (owned) return errorResponse("You already own that item", 400);
          if ((user.points || 0) < item.price) return errorResponse("Not enough Points", 400);
          try {
            const result = await db.$transaction(async (tx) => {
              const fresh = await tx.User.findUnique({ where: { id: user.id } });
              if (!fresh || (fresh.points || 0) < item.price) throw new Error("Not enough Points");
              const updated = await tx.User.update({
                where: { id: user.id },
                data: { points: { decrement: item.price } },
              });
              await tx.UserUnlock.create({ data: { userId: user.id, itemId } });
              return updated;
            });
            const unlocks = await db.UserUnlock.findMany({ where: { userId: user.id }, select: { itemId: true } });
            return json({ ok: true, points: result.points, ownedIds: unlocks.map((u) => u.itemId) });
          } catch (err) {
            return errorResponse(err.message || "Could not buy that item", 400);
          }
        }

        // ── Points shop: equip an owned or unlocked item ──
        if (path === "shop-equip") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const category = String(body.category || "");
          const fieldByCategory = {
            theme: "equippedTheme",
            brush: "equippedBrush",
            frame: "equippedFrame",
            title: "equippedTitle",
            emoji: "equippedEmojis",
            promptPack: "equippedPromptPack",
          };
          const field = fieldByCategory[category];
          if (!field) return errorResponse("Unknown item type", 400);
          const itemId = body.itemId ? String(body.itemId) : null;
          if (category === "title" && !itemId) {
            const updated = await db.User.update({ where: { id: user.id }, data: { equippedTitle: null } });
            return json({ ok: true, equipped: normalizeEquipped(updated) });
          }
          const item = itemId ? ALL_ITEMS[itemId] : null;
          if (!item || item.category !== category) return errorResponse("That item is not available", 400);
          const unlocks = await db.UserUnlock.findMany({ where: { userId: user.id }, select: { itemId: true } });
          const ownedIds = unlocks.map((u) => u.itemId);
          if (!isItemOwned(item, user.xp || 0, ownedIds)) {
            return errorResponse("Buy or unlock that item first", 400);
          }
          const updated = await db.User.update({ where: { id: user.id }, data: { [field]: item.id } });
          return json({ ok: true, equipped: normalizeEquipped(updated) });
        }

        // ── Change password ──
        if (path === "change-password") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const { currentPassword, newPassword } = body;
          if (!newPassword || newPassword.length < 8) {
            return errorResponse("New password must be at least 8 characters");
          }
          if (user.passwordHash) {
            const valid = await bcrypt.compare(currentPassword || "", user.passwordHash);
            if (!valid) return errorResponse("Current password is incorrect", 401);
          }
          const passwordHash = await bcrypt.hash(newPassword, 12);
          await db.User.update({ where: { id: user.id }, data: { passwordHash } });
          return json({ ok: true });
        }

        // ── Unlink OAuth provider ──
        if (path === "unlink-oauth") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const provider = String(body.provider || "").toLowerCase();
          if (!["google", "github", "discord"].includes(provider)) {
            return errorResponse("Invalid provider");
          }
          const accounts = await db.OAuthAccount.findMany({ where: { userId: user.id } });
          if (!user.passwordHash && accounts.length <= 1) {
            return errorResponse("Set a password before unlinking your only sign-in method", 400);
          }
          await db.OAuthAccount.deleteMany({ where: { userId: user.id, provider } });
          return json({ ok: true });
        }

        // ── Submit a report ──
        if (path === "report") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const targetType = String(body.targetType || "");
          const targetId = String(body.targetId || "");
          const reason = String(body.reason || "").trim().slice(0, 300);
          if (!["doodle", "user"].includes(targetType) || !targetId || !reason) {
            return errorResponse("Invalid report");
          }
          if (hasProfanity(reason)) {
            return errorResponse("Please keep your report clean - remove offensive words.");
          }
          const report = await db.Report.create({
            data: { targetType, targetId, reason, reporterId: user.id },
          });
          return json({ ok: true, report });
        }

        // ── Admin debug tools: self XP/Points and item ownership ──
        if (path === "admin-debug") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          if (!isAdminAccount(user)) return errorResponse("Forbidden", 403);
          const action = String(body.action || "");
          const itemFieldByCategory = {
            theme: "equippedTheme",
            brush: "equippedBrush",
            frame: "equippedFrame",
            title: "equippedTitle",
            emoji: "equippedEmojis",
            promptPack: "equippedPromptPack",
          };
          const defaultByCategory = {
            theme: "theme-light",
            brush: "brush-default",
            frame: "frame-none",
            title: null,
            emoji: "emoji-default",
            promptPack: "promptpack-default",
          };
          const debugState = async () => {
            const [fresh, unlocks] = await Promise.all([
              db.User.findUnique({ where: { id: user.id } }),
              db.UserUnlock.findMany({ where: { userId: user.id }, select: { itemId: true } }),
            ]);
            const xp = fresh?.xp || 0;
            return {
              ok: true,
              xp,
              points: fresh?.points || 0,
              level: levelProgress(xp).level,
              levelProgress: levelProgress(xp),
              equipped: normalizeEquipped(fresh),
              ownedIds: unlocks.map((u) => u.itemId),
            };
          };

          if (action === "grant") {
            const parseDelta = (value) => {
              if (value === undefined || value === null || value === "") return 0;
              const n = Number(value);
              if (!Number.isFinite(n)) return null;
              return Math.max(-1000000, Math.min(1000000, Math.trunc(n)));
            };
            const xpDelta = parseDelta(body.xp);
            const pointsDelta = parseDelta(body.points);
            if (xpDelta === null || pointsDelta === null) return errorResponse("Invalid amount", 400);
            const fresh = await db.User.findUnique({ where: { id: user.id } });
            if (!fresh) return errorResponse("User not found", 404);
            await db.User.update({
              where: { id: user.id },
              data: {
                xp: Math.max(0, (fresh.xp || 0) + xpDelta),
                points: Math.max(0, (fresh.points || 0) + pointsDelta),
              },
            });
            return json(await debugState());
          }

          if (action === "item") {
            const itemId = String(body.itemId || "");
            const wantOwned = Boolean(body.owned);
            const item = ALL_ITEMS[itemId];
            if (!item || !item.category) return errorResponse("Unknown item", 400);
            const revokedId = `revoked:${itemId}`;
            if (wantOwned) {
              await db.UserUnlock.deleteMany({ where: { userId: user.id, itemId: revokedId } });
              await db.UserUnlock.upsert({
                where: { userId_itemId: { userId: user.id, itemId } },
                create: { userId: user.id, itemId },
                update: {},
              });
            } else {
              await db.UserUnlock.deleteMany({ where: { userId: user.id, itemId } });
              const fresh = await db.User.findUnique({ where: { id: user.id } });
              // Revoke level rewards too so an admin can test the locked state.
              if (item.source === "level" && levelProgress(fresh?.xp || 0).level >= (item.level || 1)) {
                await db.UserUnlock.upsert({
                  where: { userId_itemId: { userId: user.id, itemId: revokedId } },
                  create: { userId: user.id, itemId: revokedId },
                  update: {},
                });
              } else {
                await db.UserUnlock.deleteMany({ where: { userId: user.id, itemId: revokedId } });
              }
              const unlocks = await db.UserUnlock.findMany({ where: { userId: user.id }, select: { itemId: true } });
              const stillOwned = isItemOwned(item, fresh?.xp || 0, unlocks.map((u) => u.itemId));
              const equippedKey = normalizeEquipped(fresh)[item.category];
              const itemKey = keyFromItemId(item.category, item.id);
              if (!stillOwned && equippedKey === itemKey && itemFieldByCategory[item.category]) {
                await db.User.update({
                  where: { id: user.id },
                  data: { [itemFieldByCategory[item.category]]: defaultByCategory[item.category] },
                });
              }
            }
            return json(await debugState());
          }

          return errorResponse("Invalid action", 400);
        }

        // ── Admin moderation actions ──
        if (path === "admin-action") {
          const user = await getSessionUser(request);
          if (!isAdminAccount(user)) return errorResponse("Forbidden", 403);
          const { action, targetId, reportId } = body;
          if (action === "delete_doodle" && targetId) {
            await db.Doodle.deleteMany({ where: { id: targetId } });
            await db.ShowcaseDoodle.deleteMany({ where: { id: targetId } });
            await db.Report.updateMany({ where: { targetId }, data: { status: "resolved" } });
            return json({ ok: true });
          }
          if (action === "ban_user" && targetId) {
            await db.Session.deleteMany({ where: { userId: targetId } });
            await db.User.update({ where: { id: targetId }, data: { role: "banned" } }).catch(() => {});
            await db.Report.updateMany({ where: { targetId }, data: { status: "resolved" } });
            return json({ ok: true });
          }
          if (action === "dismiss_report" && reportId) {
            await db.Report.update({ where: { id: reportId }, data: { status: "dismissed" } });
            return json({ ok: true });
          }
          if (action === "set_role" && targetId) {
            const role = String(body.role || "");
            if (!["user", "admin", "banned"].includes(role)) return errorResponse("Invalid role");
            if (targetId === user.id && !isOwnerEmail(user.email)) return errorResponse("Your own role is locked", 400);
            await db.User.update({ where: { id: targetId }, data: { role } }).catch(() => {});
            if (role === "banned") {
              await db.Session.deleteMany({ where: { userId: targetId } }).catch(() => {});
            }
            return json({ ok: true, role });
          }
          if (action === "delete_user" && targetId) {
            if (targetId === user.id && !isOwnerEmail(user.email)) {
              return errorResponse("You can't delete yourself", 400);
            }
            await db.Doodle.deleteMany({ where: { created_by_id: targetId } }).catch(() => {});
            await db.GameRecord.deleteMany({ where: { created_by_id: targetId } }).catch(() => {});
            await db.User.deleteMany({ where: { id: targetId } }).catch(() => {});
            return json({ ok: true });
          }
          return errorResponse("Invalid action");
        }

        // ── Like / Unlike doodle ──
        if (path === "like-doodle") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const doodleId = String(body.doodleId || "");
          if (!doodleId) return errorResponse("Missing doodleId");
          let doodle = await db.Doodle.findUnique({ where: { id: doodleId } });
          if (!doodle) {
            // The replay page also shows showcase doodles; allow likes on those too.
            const showcase = await db.ShowcaseDoodle.findUnique({ where: { id: doodleId } });
            if (!showcase) return errorResponse("Doodle not found", 404);
            doodle = showcase;
          }
          const isOwner = doodle.created_by_id && doodle.created_by_id === user.id;
          if (
            doodle.hidden ||
            ((doodle.visibility === "private" || doodle.visibility === "ai_only") && !isOwner && !isAdminAccount(user))
          ) {
            return errorResponse("Doodle not found", 404);
          }
          const existing = await db.DoodleLike.findUnique({
            where: { doodleId_userId: { doodleId, userId: user.id } },
          });
          if (existing) {
            await db.DoodleLike.delete({ where: { id: existing.id } });
            if (doodle.created_by_id) {
              try {
                await db.notification.deleteMany({
                  where: { userId: doodle.created_by_id, actorId: user.id, type: "like", refId: doodleId },
                });
              } catch (err) {
                console.warn("[like] notification cleanup failed:", err?.message);
              }
            }
          } else {
            await db.DoodleLike.create({ data: { doodleId, userId: user.id } });
            // Only notify the creator when the liker keeps their likes public.
            if (doodle.created_by_id && !isOwner && user.likesPublic !== false) {
              try {
                await db.notification.create({
                  data: { userId: doodle.created_by_id, actorId: user.id, type: "like", refId: doodleId },
                });
              } catch (err) {
                console.warn("[like] notification create failed:", err?.message);
              }
            }
          }
          const count = await db.DoodleLike.count({ where: { doodleId } });
          return json({ liked: !existing, count });
        }

        // ── Follow / Unfollow user ──
        if (path === "follow") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const targetUserId = String(body.targetUserId || "");
          if (!targetUserId || targetUserId === user.id) return errorResponse("Invalid target user");
          const target = await db.User.findUnique({ where: { id: targetUserId }, select: { id: true } });
          if (!target) return errorResponse("Player not found", 404);
          const existing = await db.Follow.findUnique({
            where: { followerId_followingId: { followerId: user.id, followingId: targetUserId } },
          });
          if (existing) {
            await db.Follow.delete({ where: { id: existing.id } });
            await Promise.all([
              db.notification
                .deleteMany({ where: { userId: targetUserId, actorId: user.id, type: { in: ["follow", "friend"] } } })
                .catch(() => {}),
              db.notification
                .deleteMany({ where: { userId: user.id, actorId: targetUserId, type: "friend" } })
                .catch(() => {}),
            ]);
          } else {
            await db.Follow.create({ data: { followerId: user.id, followingId: targetUserId } });
            const backFollow = await db.Follow.findUnique({
              where: { followerId_followingId: { followerId: targetUserId, followingId: user.id } },
            });
            await db.notification
              .deleteMany({ where: { userId: targetUserId, actorId: user.id, type: { in: ["follow", "friend"] } } })
              .catch(() => {});
            if (backFollow) {
              await Promise.all([
                db.notification
                  .deleteMany({ where: { userId: user.id, actorId: targetUserId, type: "friend" } })
                  .catch(() => {}),
                db.notification
                  .create({ data: { userId: targetUserId, actorId: user.id, type: "friend" } })
                  .catch(() => {}),
                db.notification
                  .create({ data: { userId: user.id, actorId: targetUserId, type: "friend" } })
                  .catch(() => {}),
              ]);
            } else {
              await db.notification
                .create({ data: { userId: targetUserId, actorId: user.id, type: "follow" } })
                .catch(() => {});
            }
          }
          const [f1, f2] = await Promise.all([
            db.Follow.findUnique({ where: { followerId_followingId: { followerId: user.id, followingId: targetUserId } } }),
            db.Follow.findUnique({ where: { followerId_followingId: { followerId: targetUserId, followingId: user.id } } }),
          ]);
          return json({
            following: !!f1,
            isFollowedBy: !!f2,
            isFriend: !!(f1 && f2),
          });
        }

        // ── Invite friend to room ──
        if (path === "invite") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const toUserId = String(body.toUserId || "").trim();
          const roomCode = String(body.roomCode || "").trim().toUpperCase();
          if (!toUserId || !roomCode) return errorResponse("Missing friend or room code");
          if (toUserId === user.id) return errorResponse("You cannot invite yourself");
          const [target, f1, f2] = await Promise.all([
            db.User.findUnique({ where: { id: toUserId }, select: { id: true, full_name: true } }),
            db.Follow.findUnique({ where: { followerId_followingId: { followerId: user.id, followingId: toUserId } } }),
            db.Follow.findUnique({ where: { followerId_followingId: { followerId: toUserId, followingId: user.id } } }),
          ]);
          if (!isOfficialRoom(roomCode)) return errorResponse("Room not found", 404);
          if (!target) return errorResponse("Player not found", 404);
          if (!(f1 && f2)) return errorResponse("You can only invite friends", 403);
          const recent = await db.GameInvite.findFirst({
            where: {
              fromUserId: user.id,
              toUserId,
              roomCode,
              status: "pending",
              created_at: { gte: new Date(Date.now() - 10 * 60 * 1000) },
            },
          });
          if (!recent) {
            await db.GameInvite.create({
              data: { fromUserId: user.id, toUserId, roomCode },
            });
          }
          return json({ ok: true, toName: target.full_name || "Friend" });
        }

        // ── Dismiss invite ──
        if (path === "invite-dismiss") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const inviteId = String(body.inviteId || "");
          if (inviteId) {
            await db.GameInvite.deleteMany({ where: { id: inviteId, toUserId: user.id } }).catch(() => {});
          }
          return json({ ok: true });
        }

        // ── Mark notifications as read ──
        if (path === "notifications-read") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const notificationId = body.notificationId ? String(body.notificationId) : null;
          if (notificationId) {
            await db.notification
              .updateMany({ where: { id: notificationId, userId: user.id }, data: { read: true } })
              .catch(() => {});
          } else {
            await db.notification
              .updateMany({ where: { userId: user.id, read: false }, data: { read: true } })
              .catch(() => {});
          }
          return json({ ok: true });
        }

        // ── Dismiss notification ──
        if (path === "notification-dismiss") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const notificationId = String(body.notificationId || "");
          if (notificationId) {
            await db.notification
              .deleteMany({ where: { id: notificationId, userId: user.id } })
              .catch(() => {});
          }
          return json({ ok: true });
        }

        // ── MCP respond ──
        if (path === "mcp/respond") {
          const { ctx, action } = body;
          if (!ctx) return errorResponse("Missing ctx", 400);
          return json({ redirect_url: "/" });
        }

        // ── Two-factor authentication: authenticator app (TOTP) ──
        if (path === "mfa/totp/setup") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const secret = generateTotpSecret();
          await db.TotpCredential.deleteMany({ where: { userId: user.id, verified: false } });
          await db.TotpCredential.create({ data: { userId: user.id, secret: encryptSecret(secret), verified: false } });
          const uri = totpUri({ secret, email: user.email });
          const qr = await QRCode.toDataURL(uri, { width: 220, margin: 1 }).catch(() => null);
          return json({
            secret,
            secret_formatted: formatTotpSecret(secret),
            otpauth_url: uri,
            qr_code: qr,
          });
        }

        if (path === "mfa/totp/enable") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const pending = await db.TotpCredential.findFirst({ where: { userId: user.id, verified: false } });
          if (!pending) return errorResponse("Start the authenticator setup again", 400);
          const secret = decryptSecret(pending.secret);
          if (!secret || !verifyTotp(secret, body.code)) return errorResponse("That code did not work. Check your app and try again.", 400);
          await db.TotpCredential.deleteMany({ where: { userId: user.id } });
          await db.TotpCredential.create({ data: { userId: user.id, secret: pending.secret, verified: true } });
          return json({ ok: true });
        }

        if (path === "mfa/totp/disable") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const current = await db.TotpCredential.findFirst({ where: { userId: user.id, verified: true } });
          if (!current) return errorResponse("Authenticator app is not enabled", 400);
          const secret = decryptSecret(current.secret);
          if (!secret || !verifyTotp(secret, body.code)) return errorResponse("That code did not work. Check your app and try again.", 400);
          await db.TotpCredential.deleteMany({ where: { userId: user.id } });
          return json({ ok: true });
        }

        // ── Two-factor authentication: email codes ──
        if (path === "mfa/email/start") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          if (!emailTwoFactorConfigured()) return errorResponse("Email verification codes are not configured on this server.", 400);
          const action = body.action === "disable" ? "disable" : "enable";
          if (action === "disable" && !user.emailMfaEnabled) return errorResponse("Email codes are not enabled", 400);
          const code = sixDigitCode();
          try {
            await sendTwoFactorEmail(user.email, code);
          } catch (err) {
            return errorResponse(err.message || "Could not send the email code", 502);
          }
          return json({
            ok: true,
            token: signToken({ purpose: "mfa-email-settings", userId: user.id, action, codeHash: hashCode(code) }, "10m"),
          });
        }

        if (path === "mfa/email/finish") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const action = body.action === "disable" ? "disable" : "enable";
          const payload = verifyToken(body.token);
          if (
            !payload ||
            payload.purpose !== "mfa-email-settings" ||
            payload.userId !== user.id ||
            payload.action !== action ||
            payload.codeHash !== hashCode(body.code)
          ) {
            return errorResponse("That code did not work or has expired.", 400);
          }
          await db.User.update({ where: { id: user.id }, data: { emailMfaEnabled: action === "enable" } });
          return json({ ok: true, emailEnabled: action === "enable" });
        }

        // ── Two-factor authentication: passkeys ──
        if (path === "passkeys/register-options") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const { rpID } = rpFromRequest(request);
          const existing = await db.PasskeyCredential.findMany({ where: { userId: user.id } });
          const options = await generateRegistrationOptions({
            rpName: "Doodle Relay",
            rpID,
            userName: user.email,
            userDisplayName: user.full_name || user.email,
            userID: Buffer.from(user.id, "utf8"),
            attestationType: "none",
            excludeCredentials: existing.map((p) => ({
              id: p.credentialID,
              transports: parseTransports(p.transports),
            })),
            authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
            // Only offer classic algorithms. Newer ML-DSA (post-quantum) keys can
            // register but some managers (e.g. Proton Pass) cannot sign with them.
            supportedAlgorithmIDs: [COSEALG.ES256, COSEALG.RS256],
          });
          return json({
            options,
            token: signToken({ purpose: "passkey-register", userId: user.id, challenge: options.challenge }, "5m"),
          });
        }

        if (path === "passkeys/register-verify") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const payload = verifyToken(body.token);
          if (!payload || payload.purpose !== "passkey-register" || payload.userId !== user.id) {
            return errorResponse("Passkey setup expired. Try again.", 400);
          }
          const { origin, rpID } = rpFromRequest(request);
          try {
            const verification = await verifyRegistrationResponse({
              response: body.response,
              expectedChallenge: payload.challenge,
              expectedOrigin: origin,
              expectedRPID: rpID,
              requireUserVerification: false,
              supportedAlgorithmIDs: [COSEALG.ES256, COSEALG.RS256],
            });
            if (!verification.verified || !verification.registrationInfo) {
              return errorResponse("Could not verify the passkey", 400);
            }
            const cred = verification.registrationInfo.credential;
            const transports = (body.response && body.response.response && body.response.response.transports) || cred.transports || [];
            await db.PasskeyCredential.create({
              data: {
                userId: user.id,
                credentialID: cred.id,
                publicKey: Buffer.from(cred.publicKey).toString("base64url"),
                counter: cred.counter || 0,
                transports: JSON.stringify(transports),
                name: String(body.name || "Passkey").slice(0, 40),
              },
            });
            return json({ ok: true });
          } catch (err) {
            return errorResponse(err.message || "Could not verify the passkey", 400);
          }
        }

        if (path === "passkeys/remove") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const id = String(body.id || "");
          if (!id) return errorResponse("Missing passkey id", 400);
          await db.PasskeyCredential.deleteMany({ where: { id, userId: user.id } });
          return json({ ok: true });
        }

        if (path === "passkeys/login-options") {
          const payload = verifyToken(body.challenge_token);
          if (!payload || payload.purpose !== "mfa") return errorResponse("Sign in expired. Try again.", 401);
          const user = await db.User.findUnique({ where: { id: payload.userId } });
          if (!user) return errorResponse("Sign in expired. Try again.", 401);
          if (user.role === "banned") return errorResponse("This account has been banned.", 403);
          const passkeys = await db.PasskeyCredential.findMany({ where: { userId: user.id } });
          if (!passkeys.length) return errorResponse("No passkey is set up for this account.", 400);
          const { rpID } = rpFromRequest(request);
          const options = await generateAuthenticationOptions({
            rpID,
            allowCredentials: passkeys.map((p) => ({ id: p.credentialID, transports: parseTransports(p.transports) })),
            userVerification: "preferred",
          });
          return json({
            options,
            token: signToken({ purpose: "passkey-login", userId: user.id, challenge: options.challenge }, "5m"),
          });
        }

        if (path === "passkeys/login-verify") {
          const payload = verifyToken(body.token);
          if (!payload || payload.purpose !== "passkey-login") return errorResponse("Passkey sign-in expired. Try again.", 401);
          const user = await db.User.findUnique({ where: { id: payload.userId } });
          if (!user) return errorResponse("Passkey sign-in expired. Try again.", 401);
          if (user.role === "banned") return errorResponse("This account has been banned.", 403);
          const credId = String((body.response && body.response.id) || "");
          const row = await db.PasskeyCredential.findFirst({ where: { userId: user.id, credentialID: credId } });
          if (!row) return errorResponse("That passkey is not set up for this account.", 400);
          const { origin, rpID } = rpFromRequest(request);
          try {
            const verification = await verifyAuthenticationResponse({
              response: body.response,
              expectedChallenge: payload.challenge,
              expectedOrigin: origin,
              expectedRPID: rpID,
              requireUserVerification: false,
              credential: {
                id: row.credentialID,
                publicKey: new Uint8Array(Buffer.from(row.publicKey, "base64url")),
                counter: row.counter,
                transports: parseTransports(row.transports),
              },
            });
            if (!verification.verified) return errorResponse("Could not verify the passkey", 400);
            await db.PasskeyCredential.update({
              where: { id: row.id },
              data: { counter: verification.authenticationInfo.newCounter },
            });
            const token = await createSession(user, request);
            return json({ access_token: token, user: { id: user.id, email: user.email } });
          } catch (err) {
            return errorResponse(err.message || "Could not verify the passkey", 400);
          }
        }

        // ── Two-factor challenge during sign-in ──
        if (path === "mfa/email/send") {
          const payload = verifyToken(body.challenge_token);
          if (!payload || payload.purpose !== "mfa") return errorResponse("Sign in expired. Try again.", 401);
          const user = await db.User.findUnique({ where: { id: payload.userId } });
          if (!user) return errorResponse("Sign in expired. Try again.", 401);
          if (user.role === "banned") return errorResponse("This account has been banned.", 403);
          if (!user.emailMfaEnabled || !emailTwoFactorConfigured()) return errorResponse("Email codes are not enabled", 400);
          const code = sixDigitCode();
          try {
            await sendTwoFactorEmail(user.email, code);
          } catch (err) {
            return errorResponse(err.message || "Could not send the email code", 502);
          }
          return json({
            ok: true,
            token: signToken({ purpose: "mfa-login-email", userId: user.id, challenge: payload.challenge, codeHash: hashCode(code) }, "10m"),
          });
        }

        if (path === "mfa/verify") {
          const payload = verifyToken(body.challenge_token);
          if (!payload || payload.purpose !== "mfa") return errorResponse("Sign in expired. Try again.", 401);
          const user = await db.User.findUnique({ where: { id: payload.userId } });
          if (!user) return errorResponse("Sign in expired. Try again.", 401);
          if (user.role === "banned") return errorResponse("This account has been banned.", 403);
          const method = String(body.method || "").toLowerCase();
          let ok = false;
          if (method === "totp") {
            const cred = await db.TotpCredential.findFirst({ where: { userId: user.id, verified: true } });
            const secret = cred ? decryptSecret(cred.secret) : null;
            ok = !!secret && verifyTotp(secret, body.code);
          } else if (method === "email") {
            const codePayload = verifyToken(body.code_token);
            ok =
              !!user.emailMfaEnabled &&
              emailTwoFactorConfigured() &&
              !!codePayload &&
              codePayload.purpose === "mfa-login-email" &&
              codePayload.userId === user.id &&
              codePayload.challenge === payload.challenge &&
              codePayload.codeHash === hashCode(body.code);
          }
          if (!ok) return errorResponse("That code did not work. Check it and try again.", 400);
          const token = await createSession(user, request);
          return json({ access_token: token, user: { id: user.id, email: user.email } });
        }

        // ── Account deletion with password or two-factor verification ──
        if (path === "delete-account/email/send") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          if (!user.emailMfaEnabled || !emailTwoFactorConfigured()) {
            return errorResponse("Email codes are not enabled for this account.", 400);
          }
          const code = sixDigitCode();
          try {
            await sendTwoFactorEmail(user.email, code);
          } catch (err) {
            return errorResponse(err.message || "Could not send the email code", 502);
          }
          return json({
            ok: true,
            emailToken: signToken({ purpose: "delete-account-email", userId: user.id, codeHash: hashCode(code) }, "10m"),
          });
        }

        if (path === "delete-account/passkey/options") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const passkeys = await db.PasskeyCredential.findMany({ where: { userId: user.id } });
          if (!passkeys.length) return errorResponse("No passkey is set up for this account.", 400);
          const { rpID } = rpFromRequest(request);
          const options = await generateAuthenticationOptions({
            rpID,
            allowCredentials: passkeys.map((p) => ({ id: p.credentialID, transports: parseTransports(p.transports) })),
            userVerification: "preferred",
          });
          return json({
            options,
            passkeyToken: signToken({ purpose: "delete-account-passkey", userId: user.id, challenge: options.challenge }, "5m"),
          });
        }

        if (path === "delete-account") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const method = String(body.method || "").toLowerCase();

          if (method === "password") {
            if (!user.passwordHash) {
              return errorResponse("This account has no password. Use a two-factor method instead.", 400);
            }
            if (!body.password) return errorResponse("Enter your password.", 400);
            const valid = await bcrypt.compare(String(body.password), user.passwordHash);
            if (!valid) return errorResponse("Incorrect password.", 400);
          } else if (method === "totp") {
            const cred = await db.TotpCredential.findFirst({ where: { userId: user.id, verified: true } });
            const secret = cred ? decryptSecret(cred.secret) : null;
            if (!secret) return errorResponse("Authenticator app is not enabled for this account.", 400);
            if (!verifyTotp(secret, String(body.code || ""))) {
              return errorResponse("That code did not work. Check it and try again.", 400);
            }
          } else if (method === "email") {
            const codePayload = verifyToken(body.emailToken);
            const valid =
              !!user.emailMfaEnabled &&
              emailTwoFactorConfigured() &&
              !!codePayload &&
              codePayload.purpose === "delete-account-email" &&
              codePayload.userId === user.id &&
              codePayload.codeHash === hashCode(String(body.code || ""));
            if (!valid) return errorResponse("That code did not work. Check it and try again.", 400);
          } else if (method === "passkey") {
            const payload = verifyToken(body.passkeyToken);
            if (!payload || payload.purpose !== "delete-account-passkey" || payload.userId !== user.id) {
              return errorResponse("Passkey check expired. Try again.", 400);
            }
            const credId = String((body.response && body.response.id) || "");
            const row = await db.PasskeyCredential.findFirst({ where: { userId: user.id, credentialID: credId } });
            if (!row) return errorResponse("That passkey is not set up for this account.", 400);
            const { origin, rpID } = rpFromRequest(request);
            try {
              const verification = await verifyAuthenticationResponse({
                response: body.response,
                expectedChallenge: payload.challenge,
                expectedOrigin: origin,
                expectedRPID: rpID,
                requireUserVerification: false,
                credential: {
                  id: row.credentialID,
                  publicKey: new Uint8Array(Buffer.from(row.publicKey, "base64url")),
                  counter: row.counter,
                  transports: parseTransports(row.transports),
                },
              });
              if (!verification.verified) return errorResponse("Could not verify the passkey", 400);
              await db.PasskeyCredential.update({
                where: { id: row.id },
                data: { counter: verification.authenticationInfo.newCounter },
              });
            } catch (err) {
              return errorResponse(err.message || "Could not verify the passkey", 400);
            }
          } else {
            return errorResponse("Choose a verification method.", 400);
          }

          await deleteUserAccount(db, user.id);
          return json({ ok: true });
        }

        return errorResponse("Not found", 404);
      },
    },
  },
});
