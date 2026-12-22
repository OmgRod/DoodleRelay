// src/server.js
// Self-hosted HTTP + WebSocket server for DoodleRelay.

import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { WebSocketServer } from "ws";
import { createServerActors } from "../shims/sdk/actors.js";

const startHandler = createStartHandler((ctx) => defaultStreamHandler(ctx));
const { Matchmaker, RelayRoom } = createServerActors();
const wss = new WebSocketServer({ noServer: true });

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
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
  if (typeof roomCode === "string" && roomCode.trim()) {
    return roomCode.trim().toUpperCase();
  }
  return "DEFAULT";
}

function bridgeWebSocketToActor(ws, actorConn) {
  const unsub = actorConn.subscribe((msg) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    actorConn.send(msg);
  });

  ws.on("close", () => {
    if (typeof unsub === "function") {
      unsub();
    } else if (unsub && typeof unsub.unsubscribe === "function") {
      unsub.unsubscribe();
    }
    actorConn.close();
  });

  ws.on("error", (err) => {
    console.error("[ws] error:", err);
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
  res.writeHead(fetchRes.status, Object.fromEntries(fetchRes.headers.entries()));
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
const clientDir = path.resolve(thisDir, "../client");

function tryServeStatic(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  if (!fs.existsSync(clientDir)) return false;

  const reqUrl = new URL(req.url || "/", "http://localhost");
  const safePath = path.normalize(decodeURIComponent(reqUrl.pathname)).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(clientDir, safePath);

  if (!filePath.startsWith(clientDir)) return false;
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "content-type": MIME_TYPES[ext] || "application/octet-stream" });
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const server = createServer(async (req, res) => {
  try {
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
      const actorConn = await RelayRoom(roomCode).connect(`ws_${Date.now()}`);
      wss.handleUpgrade(request, socket, head, (ws) => bridgeWebSocketToActor(ws, actorConn));
    } else if (pathname.startsWith("/api/actors/matchmaker/")) {
      const actorConn = await Matchmaker.connect(`ws_${Date.now()}`);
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
