// shims/sdk/index.js
/**
 * Custom local SDK shim — replaces @base44/sdk.
 * Works on the server (direct Prisma access) and in the browser (fetch to /api/* routes).
 * No dependency on Base44 hosted infrastructure, SSL certificates, or remote auth/actor servers.
 */

import { createServerActors, createBrowserActors } from "./actors.js";

const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://doodlerelay:doodlerelay_password@postgres:5432/doodlerelay?schema=public";

function isOwnerEmail(email) {
  const raw = (typeof process !== "undefined" && process.env && (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL)) || "";
  const target = String(email || "").trim().toLowerCase();
  if (!target) return false;
  return String(raw)
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .includes(target);
}

let prismaPromise;
async function getPrisma() {
  if (typeof window !== "undefined") return null;
  if (!prismaPromise) {
    const { PrismaClient } = await import("@prisma/client");
    prismaPromise = new PrismaClient({
      datasources: { db: { url: DATABASE_URL } },
    });
  }
  return prismaPromise;
}

// ── AI server (local) ──────────────────────────────────────────────────────────

const AI_BASE_URL = process.env.AI_BASE_URL || "http://127.0.0.1:7865";
const DRAW_WIDTH = 232;
const DRAW_HEIGHT = 216;

/** The app sends a full drawing instruction; the local AI server wants the prompt itself. */
function extractPrompt(raw) {
  const text = String(raw || "");
  const match = /^"(.+)"$/m.exec(text);
  return (match ? match[1] : text).trim();
}

async function invokeLLM({ prompt }) {
  const cleanPrompt = extractPrompt(prompt);
  const res = await fetch(`${AI_BASE_URL}/draw`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: cleanPrompt, width: DRAW_WIDTH, height: DRAW_HEIGHT, steps: 4 }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`AI server error: ${res.status} ${body}`);
  }
  const data = await res.json();
  const rawPaths = Array.isArray(data.paths) ? data.paths : [];
  // Return the { color, size, points } schema with 0..1 coordinates that the
  // caller (planBotDoodle -> toStrokes) expects. Cached paths arrive as
  // { color, radius, points } in DRAW_WIDTH x DRAW_HEIGHT pixels.
  const paths = rawPaths.map((path) => {
    if (Array.isArray(path.points)) {
      return {
        color: path.color ?? 0,
        size: path.radius === 3 || path.size === 2 ? 2 : 1,
        points: path.points.map((pt) => [
          Math.max(0, Math.min(1, Number(pt[0]) / DRAW_WIDTH)),
          Math.max(0, Math.min(1, Number(pt[1]) / DRAW_HEIGHT)),
        ]),
      };
    }
    const flat = Array.isArray(path.p) ? path.p : [];
    const points = [];
    for (let i = 0; i + 1 < flat.length; i += 2) points.push([flat[i], flat[i + 1]]);
    return { color: path.c ?? 0, size: path.s === 2 ? 2 : 1, points };
  });
  return { paths, ar: 4 / 3 };
}

function aiGatewayConnection() {
  return { baseURL: AI_BASE_URL, token: "local-ai-token", headers: {} };
}

// ── Local auth helpers (session tokens in localStorage / cookies) ──────────────

const TOKEN_KEYS = ["doodlerelay_session_token", "token"];

function getStoredToken() {
  if (typeof window === "undefined") return null;
  for (const key of TOKEN_KEYS) {
    try {
      const v = window.localStorage.getItem(key);
      if (v) return v;
    } catch { /* ignore */ }
  }
  return null;
}

function setStoredToken(token) {
  if (typeof window === "undefined") return;
  for (const key of TOKEN_KEYS) {
    try { window.localStorage.setItem(key, token); } catch { /* ignore */ }
  }
}

function clearStoredToken() {
  if (typeof window === "undefined") return;
  for (const key of TOKEN_KEYS) {
    try { window.localStorage.removeItem(key); } catch { /* ignore */ }
  }
}

// ── Entity proxy ───────────────────────────────────────────────────────────────

async function entityRequest(entity, method, path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  else {
    const t = getStoredToken();
    if (t) headers.Authorization = `Bearer ${t}`;
  }
  const res = await fetch(`/api/base44/entities/${entity}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = new Error(`Entity request failed: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function normaliseFilter(where, options) {
  let orderBy, limit, skip;
  if (options === undefined) { orderBy = undefined; limit = undefined; skip = undefined; }
  else if (typeof options === "string") { orderBy = options; limit = undefined; skip = undefined; }
  else { orderBy = options.orderBy; limit = options.limit; skip = options.skip ?? options.offset; }
  return { where: where || {}, orderBy, limit, skip };
}

const JSON_FIELDS = {
  User: ["permissions"],
  Doodle: ["strokes"],
  DoodleCache: ["strokes"],
  ShowcaseDoodle: ["strokes"],
  GameRecord: [],
  Report: ["snapshot"],
};

function toJsonFields(data, fields) {
  const out = { ...data };
  for (const f of fields) {
    if (out[f] !== undefined && typeof out[f] !== "string") out[f] = JSON.stringify(out[f]);
  }
  return out;
}

function fromJsonFields(item, fields) {
  if (!item) return item;
  const out = { ...item };
  for (const [k, v] of Object.entries(out)) {
    if (v instanceof Date) out[k] = v.toISOString();
  }
  for (const f of fields) {
    if (out[f] !== undefined && typeof out[f] === "string") {
      try { out[f] = JSON.parse(out[f]); } catch { /* ignore */ }
    }
  }
  return out;
}

function makeServerEntity(modelName) {
  const jsonFields = JSON_FIELDS[modelName] || [];
  return {
    async list(orderBy, limit) {
      return this.filter({}, { orderBy, limit });
    },
    async filter(where, options) {
      const db = await getPrisma();
      const { where: w, orderBy, limit, skip } = normaliseFilter(where, options);
      const ob = orderBy ? { [orderBy.replace(/^-/, "")]: orderBy.startsWith("-") ? "desc" : "asc" } : undefined;
      const items = await db[modelName].findMany({ where: w, orderBy: ob, take: limit, skip });
      return { items: items.map((i) => fromJsonFields(i, jsonFields)) };
    },
    async get(id) {
      const db = await getPrisma();
      const item = await db[modelName].findUnique({ where: { id } });
      return fromJsonFields(item, jsonFields);
    },
    async create(data) {
      const db = await getPrisma();
      return db[modelName].create({ data: toJsonFields(data, jsonFields) });
    },
    async update(id, data) {
      const db = await getPrisma();
      return db[modelName].update({ where: { id }, data: toJsonFields(data, jsonFields) });
    },
    async deleteMany(input) {
      const db = await getPrisma();
      const where =
        input && typeof input === "object" && input.where && typeof input.where === "object"
          ? input.where
          : input || {};
      return db[modelName].deleteMany({ where });
    },
    async count(where) {
      const db = await getPrisma();
      return db[modelName].count({ where: where || {} });
    },
  };
}

const makeServerEntities = () => ({
  User: makeServerEntity("User"),
  GameRecord: makeServerEntity("GameRecord"),
  Doodle: makeServerEntity("Doodle"),
  DoodleCache: makeServerEntity("DoodleCache"),
  ShowcaseDoodle: makeServerEntity("ShowcaseDoodle"),
  Report: makeServerEntity("Report"),
  Follow: makeServerEntity("Follow"),
  GameInvite: makeServerEntity("GameInvite"),
  Notification: makeServerEntity("Notification"),
  Session: makeServerEntity("Session"),
  UserEmail: makeServerEntity("UserEmail"),
  OAuthAccount: makeServerEntity("OAuthAccount"),
  PasskeyCredential: makeServerEntity("PasskeyCredential"),
  TotpCredential: makeServerEntity("TotpCredential"),
});

function makeBrowserEntity(entityName) {
  return {
    async list(orderBy, limit) {
      return this.filter({}, { orderBy, limit });
    },
    async filter(where, options) {
      const { where: w, orderBy, limit } = normaliseFilter(where, options);
      const qs = new URLSearchParams();
      if (w && Object.keys(w).length) qs.set("where", JSON.stringify(w));
      if (orderBy) qs.set("orderBy", orderBy);
      if (limit) qs.set("limit", String(limit));
      return entityRequest(entityName, "GET", `?${qs.toString()}`);
    },
    async get(id) {
      return entityRequest(entityName, "GET", `?id=${encodeURIComponent(id)}`);
    },
    async create(data) {
      return entityRequest(entityName, "POST", "", data);
    },
    async update(id, data) {
      return entityRequest(entityName, "PATCH", `?id=${encodeURIComponent(id)}`, data);
    },
    async deleteMany(where) {
      return entityRequest(entityName, "DELETE", "", { where });
    },
    async count(where) {
      const qs = new URLSearchParams();
      if (where && Object.keys(where).length) qs.set("where", JSON.stringify(where));
      return entityRequest(entityName, "GET", `?count=1&${qs.toString()}`);
    },
  };
}

const makeBrowserEntities = () => ({
  User: makeBrowserEntity("User"),
  GameRecord: makeBrowserEntity("GameRecord"),
  Doodle: makeBrowserEntity("Doodle"),
  DoodleCache: makeBrowserEntity("DoodleCache"),
  ShowcaseDoodle: makeBrowserEntity("ShowcaseDoodle"),
});

// ── Auth API (browser: fetch to /api/base44/auth/*) ────────────────────────────

async function authRequest(method, path, body, token) {
  const t = token || getStoredToken();
  const headers = { "Content-Type": "application/json" };
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`/api/base44/auth/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) {
    const err = new Error(data.error || data.detail || `Auth error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function makeServerAuth(token) {
  return {
    async me() {
      const db = await getPrisma();
      if (!token) throw Object.assign(new Error("No token"), { status: 401 });
      const session = await db.Session.findUnique({ where: { token }, include: { user: true } });
      const user = session && session.expiresAt >= new Date() ? session.user : await db.User.findUnique({ where: { id: token } });
      if (!user) throw Object.assign(new Error("Invalid token"), { status: 401 });
      if (user.role === "banned") throw Object.assign(new Error("This account has been banned."), { status: 403 });
      let permissions = user.permissions;
      if (typeof permissions === "string") {
        try { permissions = JSON.parse(permissions); } catch { /* ignore */ }
      }
      return {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        permissions,
        isOwner: isOwnerEmail(user.email),
      };
    },
    hasToken() { return !!token; },
    setToken() { /* server-side: token is fixed at client creation */ },
    async logout() { /* no-op on server */ },
    async register() { throw new Error("Use /register page"); },
    async verifyOtp() { throw new Error("Use /verify-otp page"); },
    async resendOtp() { throw new Error("Use /resend-otp page"); },
    async resetPasswordRequest() { throw new Error("Use /forgot-password page"); },
    async resetPassword() { throw new Error("Use /reset-password page"); },
    async loginWithProvider() { throw new Error("Use provider redirect"); },
    async redirectToLogin() { throw new Error("Use redirect"); },
  };
}

function makeBrowserAuth() {
  return {
    async me() {
      const res = await authRequest("GET", "me");
      return res?.user ?? res;
    },
    hasToken() { return !!getStoredToken(); },
    setToken(token) { setStoredToken(token); },
    async logout() { clearStoredToken(); },
    async register(data) { return authRequest("POST", "register", data); },
    async verifyOtp(data) { return authRequest("POST", "verify-otp", data); },
    async resendOtp(email) { return authRequest("POST", "resend-otp", { email }); },
    async resetPasswordRequest(email) { return authRequest("POST", "reset-password-request", { email }); },
    async resetPassword(data) { return authRequest("POST", "reset-password", data); },
    async loginWithProvider() { /* redirect handled by pages */ },
    async redirectToLogin(redirectUrl) {
      if (typeof window !== "undefined") {
        const target = redirectUrl ? `?redirect=${encodeURIComponent(redirectUrl)}` : "";
        window.location.assign(`/login${target}`);
      }
    },
  };
}

// ── MCP stub ───────────────────────────────────────────────────────────────────

function makeServerMcp() {
  return {
    async getConsentInfo() {
      return { authenticated: false, login_path: "/login", client_name: "Local AI client", app_name: "DoodleRelay", tools: [] };
    },
    async respondToConsent() {
      return { redirect_url: "/" };
    },
  };
}

function makeBrowserMcp() {
  return {
    async getConsentInfo(ctx) { return authRequest("GET", `mcp/consent-info?ctx=${encodeURIComponent(ctx)}`); },
    async respondToConsent(ctx, action) { return authRequest("POST", "mcp/respond", { ctx, action }); },
  };
}

// ── Local actors host ──────────────────────────────────────────────────────────

function makeServerActors() {
  return createServerActors();
}

function makeBrowserActors() {
  return createBrowserActors();
}

// ── Client factory ─────────────────────────────────────────────────────────────

function createClientInstance({ auth, entities, asServiceRole, mcp, actors }) {
  return {
    auth,
    entities,
    asServiceRole: {
      entities: asServiceRole.entities || entities,
      integrations: {
        Core: {
          InvokeLLM: invokeLLM,
        },
      },
      aiGateway: {
        connection: aiGatewayConnection,
      },
    },
    mcp,
    actors,
  };
}

export function createClient({ token } = {}) {
  const isServer = typeof window === "undefined";
  const auth = isServer ? makeServerAuth(token) : makeBrowserAuth();
  const entities = isServer ? makeServerEntities() : makeBrowserEntities();
  const mcp = isServer ? makeServerMcp() : makeBrowserMcp();
  const actors = isServer ? makeServerActors() : makeBrowserActors();
  return createClientInstance({
    auth,
    entities,
    asServiceRole: {
      entities,
      integrations: { Core: { InvokeLLM: invokeLLM } },
      aiGateway: { connection: aiGatewayConnection },
    },
    mcp,
    actors,
  });
}

export function createClientFromRequest(request) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  let cookieToken = null;
  const cookieHeader = request.headers.get("cookie") || "";
  const sessionMatch = cookieHeader.match(/doodlerelay_session_token=([^;]+)/);
  if (sessionMatch) cookieToken = sessionMatch[1];
  const tokenToUse = token || cookieToken;
  const auth = makeServerAuth(tokenToUse);
  const entities = makeServerEntities();
  const mcp = makeServerMcp();
  const actors = makeServerActors();
  return createClientInstance({
    auth,
    entities,
    asServiceRole: {
      entities,
      integrations: { Core: { InvokeLLM: invokeLLM } },
      aiGateway: { connection: aiGatewayConnection },
    },
    mcp,
    actors,
  });
}

export function getAccessToken() {
  return getStoredToken();
}
