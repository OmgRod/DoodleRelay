import { createFileRoute } from "@tanstack/react-router";
import { getPrisma } from "@/lib/prisma.server";
import { createClientFromRequest } from "@base44/sdk";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { hasProfanity } from "@/lib/profanity";

const JWT_SECRET = process.env.JWT_SECRET || "doodlerelay-local-secret-change-in-production";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Helper: extract bearer token from request
function bearerToken(request) {
  const auth = request.headers.get("authorization") || "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : null;
}

// Helper: verify session token and return user
async function getSessionUser(request) {
  const token = bearerToken(request);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = await getPrisma();
    const session = await db.Session.findUnique({
      where: { token },
      include: { user: true },
    });
    if (!session || session.expiresAt < new Date()) return null;
    return session.user;
  } catch {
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
  return token;
}

// Helper: JSON response
function json(data, status = 200) {
  return Response.json(data, { status });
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

  const proto = forwardedProto || url.protocol.replace(":", "");
  const host = forwardedHost || url.host;
  return `${proto}://${host}`;
}

export const Route = createFileRoute("/api/base44/auth/$path")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const path = params.path || "";
        const user = await getSessionUser(request);

        if (path === "me") {
          if (!user) return json({ user: null }, 401);
          const db = await getPrisma();
          await db.User.update({ where: { id: user.id }, data: { lastSeen: new Date() } }).catch(() => {});
          let permissions = user.permissions;
          if (typeof permissions === "string") {
            try { permissions = JSON.parse(permissions); } catch { /* ignore */ }
          }
          const oauthAccounts = await db.OAuthAccount.findMany({
            where: { userId: user.id },
            select: { provider: true, email: true },
          });
          return json({
            user: {
              id: user.id,
              email: user.email,
              full_name: user.full_name,
              bio: user.bio || "",
              profileImage: user.profileImage || "",
              isProfilePublic: user.isProfilePublic ?? true,
              showDoodles: user.showDoodles ?? true,
              showStats: user.showStats ?? true,
              hasPassword: !!user.passwordHash,
              linkedProviders: oauthAccounts.map((a) => a.provider),
              role: user.role,
              permissions,
            },
          });
        }

        if (path === "admin-reports") {
          if (!user || user.role !== "admin") return errorResponse("Forbidden", 403);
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
          if (!showHidden && (!user || user.role !== "admin")) {
            where.hidden = false;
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
          const likes = await db.DoodleLike.findMany({ where: { doodleId } });
          return json({
            count: likes.length,
            liked: !!(user && likes.some((l) => l.userId === user.id)),
          });
        }

        if (path.startsWith("profile-")) {
          const targetId = path.slice("profile-".length);
          if (!targetId) return errorResponse("Missing user id", 400);
          const db = await getPrisma();
          const target = await db.User.findUnique({ where: { id: targetId } });
          if (!target) return errorResponse("Profile not found", 404);
          if (!target.isProfilePublic && user?.id !== target.id) {
            return json({
              profile: {
                id: target.id,
                full_name: target.full_name || "Player",
                isProfilePublic: false,
              },
            });
          }
          const [rawDoodles, games] = await Promise.all([
            target.showDoodles
              ? db.Doodle.findMany({
                  where: { created_by_id: target.id },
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
          return json({
            profile: {
              id: target.id,
              full_name: target.full_name || "Player",
              bio: target.bio || "",
              profileImage: target.profileImage || "",
              created_date: target.created_date,
              isProfilePublic: target.isProfilePublic ?? true,
              showDoodles: target.showDoodles ?? true,
              showStats: target.showStats ?? true,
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

        // ── OAuth2 Start: /api/base44/auth/oauth-<provider> ──
        if (path.startsWith("oauth-") && !path.startsWith("oauth-callback-")) {
          const provider = path.slice("oauth-".length).toLowerCase();
          const url = new URL(request.url);
          const returnTo = url.searchParams.get("returnTo") || "/";
          const linkToken = url.searchParams.get("linkToken") || "";
          let linkUserId = null;
          if (linkToken) {
            try {
              const payload = jwt.verify(linkToken, JWT_SECRET);
              if (payload?.userId) linkUserId = payload.userId;
            } catch { /* ignore */ }
          }
          const publicOrigin = getPublicOrigin(request);
          const callbackUrl = `${publicOrigin}/api/base44/auth/oauth-callback-${provider}`;
          const state = Buffer.from(JSON.stringify({ returnTo, linkUserId })).toString("base64url");

          if (provider === "google") {
            const clientId = process.env.GOOGLE_CLIENT_ID;
            if (!clientId) return errorResponse("Google OAuth not configured", 500);
            const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
            authUrl.searchParams.set("client_id", clientId);
            authUrl.searchParams.set("redirect_uri", callbackUrl);
            authUrl.searchParams.set("response_type", "code");
            authUrl.searchParams.set("scope", "openid email profile");
            authUrl.searchParams.set("state", state);
            return Response.redirect(authUrl.toString(), 302);
          }

          if (provider === "github") {
            const clientId = process.env.GITHUB_CLIENT_ID;
            if (!clientId) return errorResponse("GitHub OAuth not configured", 500);
            const authUrl = new URL("https://github.com/login/oauth/authorize");
            authUrl.searchParams.set("client_id", clientId);
            authUrl.searchParams.set("redirect_uri", callbackUrl);
            authUrl.searchParams.set("scope", "read:user user:email");
            authUrl.searchParams.set("state", state);
            return Response.redirect(authUrl.toString(), 302);
          }

          if (provider === "discord") {
            const clientId = process.env.DISCORD_CLIENT_ID;
            if (!clientId) return errorResponse("Discord OAuth not configured", 500);
            const authUrl = new URL("https://discord.com/api/oauth2/authorize");
            authUrl.searchParams.set("client_id", clientId);
            authUrl.searchParams.set("redirect_uri", callbackUrl);
            authUrl.searchParams.set("response_type", "code");
            authUrl.searchParams.set("scope", "identify email");
            authUrl.searchParams.set("state", state);
            return Response.redirect(authUrl.toString(), 302);
          }

          return errorResponse("Unsupported OAuth provider", 400);
        }

        // ── OAuth2 Callback: /api/base44/auth/oauth-callback-<provider> ──
        if (path.startsWith("oauth-callback-")) {
          const provider = path.slice("oauth-callback-".length).toLowerCase();
          const url = new URL(request.url);
          const code = url.searchParams.get("code");
          const stateRaw = url.searchParams.get("state") || "";
          let returnTo = "/";
          let linkUserId = null;
          try {
            const parsed = JSON.parse(Buffer.from(stateRaw, "base64url").toString("utf8"));
            if (parsed?.returnTo && String(parsed.returnTo).startsWith("/")) returnTo = parsed.returnTo;
            if (parsed?.linkUserId) linkUserId = String(parsed.linkUserId);
          } catch { /* ignore */ }

          const publicOrigin = getPublicOrigin(request);

          if (!code) {
            return Response.redirect(`${publicOrigin}/login?error=${encodeURIComponent("OAuth sign-in was cancelled")}`, 302);
          }

          const callbackUrl = `${publicOrigin}/api/base44/auth/oauth-callback-${provider}`;
          let providerAccountId = "";
          let email = "";
          let fullName = "";
          let accessToken = "";

          try {
            if (provider === "google") {
              const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({
                  code,
                  client_id: process.env.GOOGLE_CLIENT_ID || "",
                  client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
                  redirect_uri: callbackUrl,
                  grant_type: "authorization_code",
                }),
              });
              const tokenData = await tokenRes.json();
              if (!tokenRes.ok || !tokenData.access_token) throw new Error("Google token exchange failed");
              accessToken = tokenData.access_token;

              const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
                headers: { Authorization: `Bearer ${accessToken}` },
              });
              const profile = await userRes.json();
              providerAccountId = String(profile.id || "");
              email = String(profile.email || "");
              fullName = String(profile.name || email.split("@")[0] || "Player");
            } else if (provider === "github") {
              const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
                method: "POST",
                headers: { Accept: "application/json", "Content-Type": "application/json" },
                body: JSON.stringify({
                  client_id: process.env.GITHUB_CLIENT_ID || "",
                  client_secret: process.env.GITHUB_CLIENT_SECRET || "",
                  code,
                  redirect_uri: callbackUrl,
                }),
              });
              const tokenData = await tokenRes.json();
              if (!tokenRes.ok || !tokenData.access_token) throw new Error("GitHub token exchange failed");
              accessToken = tokenData.access_token;

              const userRes = await fetch("https://api.github.com/user", {
                headers: { Authorization: `Bearer ${accessToken}`, "User-Agent": "DoodleRelay" },
              });
              const profile = await userRes.json();
              providerAccountId = String(profile.id || "");
              fullName = String(profile.name || profile.login || "Player");
              email = String(profile.email || "");
              if (!email) {
                const emailsRes = await fetch("https://api.github.com/user/emails", {
                  headers: { Authorization: `Bearer ${accessToken}`, "User-Agent": "DoodleRelay" },
                });
                const emails = await emailsRes.json();
                const primary = Array.isArray(emails) ? emails.find((e) => e.primary) || emails[0] : null;
                email = String(primary?.email || `${profile.login || providerAccountId}@github.local`);
              }
            } else if (provider === "discord") {
              const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({
                  client_id: process.env.DISCORD_CLIENT_ID || "",
                  client_secret: process.env.DISCORD_CLIENT_SECRET || "",
                  grant_type: "authorization_code",
                  code,
                  redirect_uri: callbackUrl,
                }),
              });
              const tokenData = await tokenRes.json();
              if (!tokenRes.ok || !tokenData.access_token) throw new Error("Discord token exchange failed");
              accessToken = tokenData.access_token;

              const userRes = await fetch("https://discord.com/api/users/@me", {
                headers: { Authorization: `Bearer ${accessToken}` },
              });
              const profile = await userRes.json();
              providerAccountId = String(profile.id || "");
              fullName = String(profile.global_name || profile.username || "Player");
              email = String(profile.email || `${providerAccountId}@discord.local`);
            } else {
              throw new Error("Unsupported provider");
            }

            if (!providerAccountId || !email) throw new Error("Missing profile info");

            const db = await getPrisma();
            let oauthAccount = await db.OAuthAccount.findFirst({
              where: { provider, providerAccountId },
              include: { user: true },
            });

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
            }

            const sessionToken = await createSession(dbUser, request);
            const dest = new URL("/login", url.origin);
            dest.searchParams.set("oauth_token", sessionToken);
            dest.searchParams.set("returnTo", returnTo);
            return Response.redirect(dest.toString(), 302);
          } catch (err) {
            console.error(`[oauth:${provider}] callback error:`, err);
            return Response.redirect(`${url.origin}/login?error=${encodeURIComponent(`Unable to sign in with ${provider}`)}`, 302);
          }
        }

        return errorResponse("Not found", 404);
      },

      POST: async ({ request, params }) => {
        const path = params.path || "";
        const db = await getPrisma();
        const body = await request.json().catch(() => ({}));

        // ── Register ──
        if (path === "register") {
          const { email, password } = body;
          if (!email || !password) return errorResponse("Email and password required");
          if (password.length < 8) return errorResponse("Password must be at least 8 characters");

          const existing = await db.User.findUnique({ where: { email } });
          if (existing) return errorResponse("Email already registered", 409);

          const passwordHash = await bcrypt.hash(password, 12);
          const rawName = email.split("@")[0];
          const user = await db.User.create({
            data: {
              email,
              passwordHash,
              full_name: hasProfanity(rawName) ? "Player" : rawName,
              permissions: "[]",
              role: "user",
            },
          });
          await db.UserEmail.create({
            data: { userId: user.id, email, isPrimary: true, verified: false },
          });

          const token = await createSession(user, request);
          return json({ access_token: token, user: { id: user.id, email: user.email } });
        }

        // ── Login ──
        if (path === "login") {
          const { email, password } = body;
          if (!email || !password) return errorResponse("Email and password required");

          const user = await db.User.findUnique({ where: { email } });
          if (!user) return errorResponse("Invalid email or password", 401);

          const valid = await bcrypt.compare(password, user.passwordHash || "");
          if (!valid) return errorResponse("Invalid email or password", 401);

          const token = await createSession(user, request);
          return json({ access_token: token, user: { id: user.id, email: user.email } });
        }

        // ── Logout ──
        if (path === "logout") {
          const token = bearerToken(request);
          if (token) {
            await db.Session.deleteMany({ where: { token } }).catch(() => {});
          }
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

          const token = await createSession(user, request);
          return json({ access_token: token, user: { id: user.id, email: user.email } });
        }

        // ── Resend OTP ──
        if (path === "resend-otp") {
          return json({ ok: true });
        }

        // ── Password reset request ──
        if (path === "reset-password-request") {
          return json({ ok: true }); // Don't reveal if email exists
        }

        // ── Password reset ──
        if (path === "reset-password") {
          const { resetToken, newPassword } = body;
          if (!resetToken || !newPassword) return errorResponse("Missing token or password");
          if (newPassword.length < 8) return errorResponse("Password must be at least 8 characters");
          // In production, validate the reset token. For local dev, accept any token.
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
            return errorResponse("Please keep your name and bio clean — remove offensive words.");
          }
          const data = {};
          if (typeof body.full_name === "string") data.full_name = body.full_name.trim().slice(0, 60);
          if (typeof body.bio === "string") data.bio = body.bio.trim().slice(0, 300);
          if (typeof body.profileImage === "string") data.profileImage = body.profileImage.slice(0, 100000);
          if (typeof body.isProfilePublic === "boolean") data.isProfilePublic = body.isProfilePublic;
          if (typeof body.showDoodles === "boolean") data.showDoodles = body.showDoodles;
          if (typeof body.showStats === "boolean") data.showStats = body.showStats;
          const updated = await db.User.update({ where: { id: user.id }, data });
          return json({ ok: true, user: { id: updated.id, full_name: updated.full_name, bio: updated.bio, profileImage: updated.profileImage } });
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
            return errorResponse("Please keep your report clean — remove offensive words.");
          }
          const report = await db.Report.create({
            data: { targetType, targetId, reason, reporterId: user.id },
          });
          return json({ ok: true, report });
        }

        // ── Admin moderation actions ──
        if (path === "admin-action") {
          const user = await getSessionUser(request);
          if (!user || user.role !== "admin") return errorResponse("Forbidden", 403);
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
          return errorResponse("Invalid action");
        }

        // ── Like / Unlike doodle ──
        if (path === "like-doodle") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const doodleId = String(body.doodleId || "");
          if (!doodleId) return errorResponse("Missing doodleId");
          const existing = await db.DoodleLike.findUnique({
            where: { doodleId_userId: { doodleId, userId: user.id } },
          });
          if (existing) {
            await db.DoodleLike.delete({ where: { id: existing.id } });
          } else {
            await db.DoodleLike.create({ data: { doodleId, userId: user.id } });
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
          const existing = await db.Follow.findUnique({
            where: { followerId_followingId: { followerId: user.id, followingId: targetUserId } },
          });
          if (existing) {
            await db.Follow.delete({ where: { id: existing.id } });
          } else {
            await db.Follow.create({ data: { followerId: user.id, followingId: targetUserId } });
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
          const toUserId = String(body.toUserId || "");
          const roomCode = String(body.roomCode || "").trim().toUpperCase();
          if (!toUserId || !roomCode) return errorResponse("Missing friend or room code");
          await db.GameInvite.create({
            data: { fromUserId: user.id, toUserId, roomCode },
          });
          return json({ ok: true });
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

        // ── Notifications ──
        if (path === "notifications") {
          const user = await getSessionUser(request);
          if (!user) return errorResponse("Unauthorized", 401);
          const invites = await db.GameInvite.findMany({
            where: {
              toUserId: user.id,
              created_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
            },
            include: { fromUser: { select: { id: true, full_name: true, profileImage: true } } },
            orderBy: { created_at: "desc" },
            take: 20,
          });
          return json({
            invites: invites.map((inv) => ({
              id: inv.id,
              roomCode: inv.roomCode,
              fromName: inv.fromUser?.full_name || "Friend",
              fromUserId: inv.fromUserId,
              fromProfileImage: inv.fromUser?.profileImage,
              created_at: inv.created_at,
            })),
          });
        }

        // ── MCP respond ──
        if (path === "mcp/respond") {
          const { ctx, action } = body;
          if (!ctx) return errorResponse("Missing ctx", 400);
          return json({ redirect_url: "/" });
        }

        return errorResponse("Not found", 404);
      },
    },
  },
});
