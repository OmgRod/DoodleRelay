// src/server.js
// Self-hosted HTTP + WebSocket server for DoodleRelay.

import fs from "node:fs";
import path from "node:path";
import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { WebSocketServer } from "ws";
import { createOfficialRoom, createServerActors, isOfficialRoom } from "../shims/sdk/actors.js";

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
      proxyToUmami(req, res);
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
