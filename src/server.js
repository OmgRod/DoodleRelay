// src/server.js
// Self-hosted HTTP + WebSocket server for DoodleRelay.

import fs from "node:fs";
import path from "node:path";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { WebSocketServer } from "ws";
import jwt from "jsonwebtoken";
import { createOfficialRoom, createServerActors, isOfficialRoom } from "../shims/sdk/actors.js";
import { getPrisma } from "./lib/prisma.server.js";
import { tokenFromRequest } from "./lib/session-cookie.js";
import { isOwnerEmail } from "./lib/admin.server.js";
import { JWT_SECRET } from "./lib/mfa.server.js";

const startHandler = createStartHandler((ctx) => defaultStreamHandler(ctx));
const { Matchmaker, RelayRoom, sweepRooms } = createServerActors();
const wss = new WebSocketServer({ noServer: true });

// Every minute: close spam/unjoined sockets and remove rooms inactive for 30 minutes.
const roomSweepTimer = setInterval(() => {
  try {
    sweepRooms();
  } catch (err) {
    console.error("[rooms] sweep error:", err);
  }
}, 60 * 1000);
if (typeof roomSweepTimer.unref === "function") roomSweepTimer.unref();

const UMAMI_URL = (process.env.UMAMI_URL || "http://umami:3000").replace(/\/+$/, "");
const UMAMI_PUBLIC_PATHS = new Set(["/admin/stats/script.js", "/admin/stats/api/send"]);
const STUDIO_URL = (process.env.PRISMA_STUDIO_URL || "http://127.0.0.1:5555").replace(/\/+$/, "");
const STUDIO_ROOT_PATHS = new Set(["/bff", "/studio.css", "/studio.js", "/studio.js.LEGAL.txt"]);
const STUDIO_COOKIE = "dr_studio_auth";
const STUDIO_COOKIE_TTL_MS = 8 * 60 * 60 * 1000;

function requestForCookieLookup(req) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers || {})) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : String(value));
  }
  return { headers };
}

async function adminUserForRequest(req) {
  const token = tokenFromRequest(requestForCookieLookup(req));
  if (!token) return null;
  try {
    jwt.verify(token, JWT_SECRET);
    const db = await getPrisma();
    const session = await db.Session.findUnique({ where: { token }, include: { user: true } });
    if (!session || session.expiresAt < new Date()) return null;
    const user = session.user;
    if (!user || user.role === "banned") return null;
    return user;
  } catch {
    return null;
  }
}

function canUseAdminPanel(user) {
  if (!user) return false;
  let permissions = user.permissions;
  if (typeof permissions === "string") {
    try { permissions = JSON.parse(permissions); } catch { permissions = []; }
  }
  return (
    user.role === "admin" ||
    isOwnerEmail(user.email) ||
    (Array.isArray(permissions) && permissions.includes("admin_panel"))
  );
}

async function allowAdminStats(req, res, reqPath) {
  // The tracking script and its collect endpoint must stay public for all visitors.
  if (UMAMI_PUBLIC_PATHS.has(reqPath)) return true;
  const user = await adminUserForRequest(req);
  if (!user) {
    if (reqPath.startsWith("/admin/stats/api/") || (req.headers.accept || "").includes("application/json")) {
      res.writeHead(401, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return false;
    }
    const returnTo = req.url || "/admin/stats";
    res.writeHead(302, {
      location: `/login?returnTo=${encodeURIComponent(returnTo)}`,
      "cache-control": "no-store",
    });
    res.end();
    return false;
  }
  if (!canUseAdminPanel(user)) {
    res.writeHead(403, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admins only</title><body style="font-family:Arial,sans-serif;padding:24px"><h1>Admins only</h1><p>Sign in with an admin account to open the analytics dashboard.</p><p><a href="/">Back to Doodle Relay</a></p></body>'
    );
    return false;
  }
  return true;
}

function safeTextEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function studioCookieSecret() {
  return `${JWT_SECRET}:${process.env.PRISMA_STUDIO_PASSWORD || ""}`;
}

function studioCookieToken(expires) {
  const sig = createHmac("sha256", studioCookieSecret()).update(String(expires)).digest("hex");
  return `${expires}.${sig}`;
}

function hasValidStudioCookie(req) {
  const header = req.headers.cookie || "";
  const match = header.match(new RegExp(`(?:^|;\\s*)${STUDIO_COOKIE}=([^;]+)`));
  if (!match) return false;
  const [expRaw, sig] = decodeURIComponent(match[1]).split(".");
  const expires = Number(expRaw);
  if (!Number.isFinite(expires) || expires <= Date.now()) return false;
  return safeTextEqual(sig, studioCookieToken(expires).split(".")[1]);
}

function studioCookieHeader(req) {
  const expiresAt = Date.now() + STUDIO_COOKIE_TTL_MS;
  const expires = new Date(expiresAt).toUTCString();
  const https =
    (req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https" ||
    (process.env.PUBLIC_URL || "").startsWith("https://");
  const secure = https ? "; Secure" : "";
  return `${STUDIO_COOKIE}=${encodeURIComponent(studioCookieToken(expiresAt))}; Path=/; Max-Age=${STUDIO_COOKIE_TTL_MS / 1000}; Expires=${expires}; HttpOnly${secure}`;
}

function studioBasicAuthStatus(req) {
  const password = process.env.PRISMA_STUDIO_PASSWORD || "";
  if (!password) return "disabled";
  const username = process.env.PRISMA_STUDIO_USER || "admin";
  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) return "unauthorized";
  let decoded;
  try {
    decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  } catch {
    return "unauthorized";
  }
  const sep = decoded.indexOf(":");
  if (sep < 0) return "unauthorized";
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);
  return safeTextEqual(user, username) && safeTextEqual(pass, password) ? "ok" : "unauthorized";
}

async function allowStudio(req, res, reqPath) {
  const isPage = reqPath === "/admin/db" || reqPath === "/admin/db/";
  const user = await adminUserForRequest(req);
  if (!user) {
    if (isPage) {
      res.writeHead(302, {
        location: `/login?returnTo=${encodeURIComponent(req.url || "/admin/db")}`,
        "cache-control": "no-store",
      });
      res.end();
    } else {
      res.writeHead(401, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end("Unauthorized");
    }
    return false;
  }
  // The database browser is stricter than the normal admin panel: role admin or owner only.
  if (user.role !== "admin" && !isOwnerEmail(user.email)) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    res.end("Admins only");
    return false;
  }
  const basic = studioBasicAuthStatus(req);
  if (basic === "disabled") {
    res.writeHead(503, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    res.end("Prisma Studio is disabled. Set PRISMA_STUDIO_PASSWORD in .env.");
    return false;
  }
  const hasCookie = hasValidStudioCookie(req);
  if (basic !== "ok" && !hasCookie) {
    res.writeHead(401, {
      "www-authenticate": 'Basic realm="Doodle Relay Database", charset="UTF-8"',
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end("Database login required.");
    return false;
  }
  if (basic === "ok" && !hasCookie) {
    res.setHeader("set-cookie", studioCookieHeader(req));
  }
  return true;
}

function proxyToStudio(req, res) {
  const reqUrl = new URL(req.url || "/", "http://localhost");
  let upstreamPath = reqUrl.pathname;
  if (upstreamPath === "/admin/db" || upstreamPath === "/admin/db/") upstreamPath = "/";
  let target;
  try {
    target = new URL(upstreamPath + reqUrl.search, `${STUDIO_URL}/`);
  } catch (err) {
    console.error("[studio] invalid PRISMA_STUDIO_URL:", err.message);
    res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end("Database browser is not configured.");
    return;
  }
  const targetOrigin = `${target.protocol}//${target.host}`;
  const headers = {
    host: target.host,
    accept: req.headers.accept || "*/*",
    "user-agent": req.headers["user-agent"] || "",
    origin: targetOrigin,
    referer: `${targetOrigin}/`,
  };
  if (req.headers["content-type"]) headers["content-type"] = req.headers["content-type"];
  if (req.headers["accept-language"]) headers["accept-language"] = req.headers["accept-language"];
  const makeRequest = target.protocol === "https:" ? httpsRequest : httpRequest;
  const upstream = makeRequest(target, { method: req.method, headers }, (upRes) => {
    const responseHeaders = { ...upRes.headers };
    delete responseHeaders["set-cookie"];
    if (!res.headersSent) res.writeHead(upRes.statusCode || 502, responseHeaders);
    upRes.pipe(res);
  });
  upstream.on("error", (err) => {
    console.error("[studio] proxy error:", err.message);
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      res.end("Database browser is not reachable.");
    } else if (!res.writableEnded) {
      res.end();
    }
  });
  req.pipe(upstream);
}

function proxyToUmami(req, res) {
  const reqUrl = new URL(req.url || "/", "http://localhost");

  let target;
  try {
    target = new URL(reqUrl.pathname + reqUrl.search, `${UMAMI_URL}/`);
  } catch (err) {
    console.error("[umami] invalid UMAMI_URL:", err.message);
    res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end("Analytics server is not configured.");
    return;
  }

  const headers = {
    host: target.host,
    accept: req.headers.accept || "*/*",
    "user-agent": req.headers["user-agent"] || "",
    "x-forwarded-for": req.headers["x-forwarded-for"] || req.socket.remoteAddress || "",
    "x-forwarded-proto": req.headers["x-forwarded-proto"] || "http",
    "x-forwarded-host": req.headers["x-forwarded-host"] || req.headers.host || "",
  };
  for (const name of [
    "accept-language",
    "authorization",
    "cache-control",
    "content-type",
    "cookie",
    "origin",
    "referer",
    "x-umami-cache",
  ]) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }

  const makeRequest = target.protocol === "https:" ? httpsRequest : httpRequest;
  const upstream = makeRequest(target, { method: req.method, headers }, (upRes) => {
    if (!res.headersSent) res.writeHead(upRes.statusCode || 502, upRes.headers);
    upRes.pipe(res);
  });
  upstream.on("error", (err) => {
    console.error("[umami] proxy error:", err.message);
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      res.end("Analytics server is not reachable.");
    } else if (!res.writableEnded) {
      res.end();
    }
  });
  req.pipe(upstream);
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
};

function normalizeRoomCode(roomCode) {
  const raw = typeof roomCode === "string" ? roomCode : "";
  const clean = String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!clean) return "DEFAULT";
  if (clean.length === 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return clean;
}

function bridgeWebSocketToActor(ws, actorConn, roomCode) {
  let gotInitialState = false;

  const sendToWs = (msg) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "state") gotInitialState = true;
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
    if (msg.type === "kicked") {
      try {
        ws.close(4001, "kicked");
      } catch {
        // Socket already closed.
      }
    }
  };

  const sub = actorConn.subscribe(sendToWs);

  // If handleConnect already fired before subscribe() attached, ask for a fresh snapshot.
  const fallbackTimer = setTimeout(() => {
    if (!gotInitialState && ws.readyState === 1 && typeof actorConn.send === "function") {
      actorConn.send({ type: "sync" });
    }
  }, 150);

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (typeof actorConn.send === "function") {
      actorConn.send(msg);
    }
  });

  ws.on("close", () => {
    clearTimeout(fallbackTimer);
    if (typeof sub === "function") {
      sub();
    } else if (sub && typeof sub.unsubscribe === "function") {
      sub.unsubscribe();
    }
    if (typeof actorConn.close === "function") {
      actorConn.close();
    }
  });

  ws.on("error", (err) => {
    clearTimeout(fallbackTimer);
    console.error(`[ws:${roomCode || "room"}] error:`, err);
    ws.close();
  });
}

function nodeReqToFetchRequest(req) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const headers = new Headers();

  for (const [key, value] of Object.entries(req.headers || {})) {
    if (value !== undefined) {
      headers.append(key, Array.isArray(value) ? value.join(", ") : String(value));
    }
  }

  const init = { method: req.method || "GET", headers };

  if (init.method !== "GET" && init.method !== "HEAD") {
    return new Promise((resolve, reject) => {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        init.body = Buffer.concat(chunks);
        resolve(new Request(url.toString(), init));
      });
      req.on("error", reject);
    });
  }

  return Promise.resolve(new Request(url.toString(), init));
}

function fetchResponseToNodeRes(res, fetchRes) {
  const headers = {};
  for (const [key, value] of fetchRes.headers.entries()) {
    if (key !== "set-cookie") headers[key] = value;
  }
  const rawCookies = fetchRes.headers.get("set-cookie");
  const cookies = typeof fetchRes.headers.getSetCookie === "function" ? fetchRes.headers.getSetCookie() : [];
  if (cookies.length) headers["set-cookie"] = cookies;
  else if (rawCookies) headers["set-cookie"] = rawCookies;
  res.writeHead(fetchRes.status, headers);
  if (!fetchRes.body) {
    res.end();
    return Promise.resolve();
  }
  const nodeStream = Readable.fromWeb(fetchRes.body);
  return new Promise((resolve, reject) => {
    nodeStream.pipe(res);
    res.on("finish", resolve);
    res.on("error", reject);
    nodeStream.on("error", reject);
  });
}

const thisDir = path.dirname(fileURLToPath(import.meta.url));
const candidateDirs = [
  path.resolve(thisDir, "../client"),
  path.resolve(thisDir, "../public"),
  path.resolve(thisDir, "../../public"),
].filter((dir) => fs.existsSync(dir));

function tryServeStatic(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  if (candidateDirs.length === 0) return false;

  const reqUrl = new URL(req.url || "/", "http://localhost");
  const safePath = path.normalize(decodeURIComponent(reqUrl.pathname)).replace(/^(\.\.[/\\])+/, "");

  for (const dir of candidateDirs) {
    const filePath = path.join(dir, safePath);
    if (filePath.startsWith(dir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const headers = { "content-type": MIME_TYPES[ext] || "application/octet-stream" };
      if (safePath === "/sw.js") headers["cache-control"] = "no-cache";
      res.writeHead(200, headers);
      if (req.method === "HEAD") {
        res.end();
        return true;
      }
      fs.createReadStream(filePath).pipe(res);
      return true;
    }
  }

  return false;
}

const server = createServer(async (req, res) => {
  try {
    const reqPath = (req.url || "").split("?")[0];
    if (reqPath === "/admin/stats" || reqPath.startsWith("/admin/stats/")) {
      if (await allowAdminStats(req, res, reqPath)) proxyToUmami(req, res);
      return;
    }
    if (reqPath === "/admin/db" || reqPath === "/admin/db/" || STUDIO_ROOT_PATHS.has(reqPath) || reqPath.startsWith("/studio.")) {
      if (await allowStudio(req, res, reqPath)) proxyToStudio(req, res);
      return;
    }
    if (req.method === "POST" && reqPath === "/api/relay/rooms") {
      const code = createOfficialRoom();
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ code }));
      return;
    }
    if (tryServeStatic(req, res)) return;
    const request = await nodeReqToFetchRequest(req);
    const response = await startHandler(request);
    await fetchResponseToNodeRes(res, response);
  } catch (err) {
    console.error("[http] handler error:", err);
    if (!res.headersSent && !res.writableEnded) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

server.on("error", (err) => {
  console.error("[http] server error:", err);
  if (err.code === "EADDRINUSE") process.exit(1);
});

server.on("upgrade", async (request, socket, head) => {
  const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
  const pathname = url.pathname;

  try {
    if (pathname.startsWith("/api/actors/relay/")) {
      const roomCode = normalizeRoomCode(pathname.split("/").pop() || "DEFAULT");
      if (!isOfficialRoom(roomCode)) {
        // Unknown room code: kick the client straight back out.
        wss.handleUpgrade(request, socket, head, (ws) => {
          ws.send(
            JSON.stringify({
              type: "error",
              code: "room_not_found",
              message: "That room does not exist.",
            })
          );
          ws.close(4004, "room_not_found");
        });
        return;
      }
      // All connections to the same room must share ONE actor instance.
      // `connect()` uses instanceKey "default" within this room's host - never the
      // per-connection id, which would give every window its own isolated actor.
      const actorConn = await RelayRoom(roomCode).connect();
      wss.handleUpgrade(request, socket, head, (ws) =>
        bridgeWebSocketToActor(ws, actorConn, roomCode)
      );
    } else if (pathname.startsWith("/api/actors/matchmaker/")) {
      const matchKey = normalizeRoomCode(pathname.split("/").pop() || "default");
      const actorConn = await Matchmaker.connect(matchKey);
      wss.handleUpgrade(request, socket, head, (ws) => bridgeWebSocketToActor(ws, actorConn));
    } else {
      socket.destroy();
    }
  } catch (err) {
    console.error("[ws] upgrade error:", err);
    socket.destroy();
  }
});

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

server.listen(PORT, HOST, () => {
  console.log(`DoodleRelay server listening on http://${HOST}:${PORT}`);
});

export default server;
