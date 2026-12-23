import { createFileRoute } from "@tanstack/react-router";
import { getPrisma } from "@/lib/prisma.server";
import { createClientFromRequest } from "@base44/sdk";
import { maskProfanity } from "@/lib/profanity";
import { isOwnerEmail } from "@/lib/admin.server";

const ALLOWED_ENTITIES = ["User", "GameRecord", "Doodle", "DoodleCache", "ShowcaseDoodle"];
const JSON_FIELDS = {
  User: ["permissions"],
  Doodle: ["strokes"],
  DoodleCache: ["strokes"],
  ShowcaseDoodle: ["strokes"],
  GameRecord: [],
};

function toJsonFields(data, fields) {
  const out = { ...data };
  for (const f of fields) {
    if (out[f] !== undefined && typeof out[f] !== "string") out[f] = JSON.stringify(out[f]);
  }
  return out;
}

const MASK_FIELDS = {
  ShowcaseDoodle: ["prompt", "guess"],
  Doodle: ["prompt", "player_name"],
  User: ["full_name", "bio"],
  GameRecord: ["player_name"],
};

function maskEntityData(entity, data) {
  const out = { ...data };
  for (const field of MASK_FIELDS[entity] || []) {
    if (typeof out[field] === "string") out[field] = maskProfanity(out[field]);
  }
  return out;
}

function tryJsonParse(str, fallback) {
  try { return JSON.parse(str); } catch { return fallback; }
}

function fromJsonFields(item, fields) {
  if (!item) return item;
  const out = { ...item };
  for (const f of fields) {
    if (out[f] !== undefined && typeof out[f] === "string") {
      out[f] = tryJsonParse(out[f], out[f]);
    }
  }
  return out;
}

function normaliseFilter(where, options) {
  let orderBy, limit;
  if (options === undefined) { orderBy = undefined; limit = undefined; }
  else if (typeof options === "string") { orderBy = options; limit = undefined; }
  else { orderBy = options.orderBy; limit = options.limit; }
  return { where: where || {}, orderBy, limit };
}

function json(data, status = 200) {
  return Response.json(data, { status });
}

function errorResponse(message, status = 400) {
  return json({ error: message }, status);
}

async function requestUser(request, db) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  try {
    const session = await db.Session.findUnique({ where: { token }, include: { user: true } });
    const user = session && session.expiresAt >= new Date() ? session.user : await db.User.findUnique({ where: { id: token } });
    if (user?.role === "banned") return null;
    return user;
  } catch {
    return null;
  }
}

function isAdminUser(user) {
  if (!user) return false;
  let permissions = user.permissions;
  if (typeof permissions === "string") {
    try { permissions = JSON.parse(permissions); } catch { permissions = []; }
  }
  return user.role === "admin" || isOwnerEmail(user.email) || (Array.isArray(permissions) && permissions.includes("admin_panel"));
}

function canSeeDoodle(doodle, user) {
  if (!doodle) return false;
  if (isAdminUser(user)) return true;
  if (doodle.created_by_id && user && doodle.created_by_id === user.id) return true;
  if (doodle.visibility === "private") return false;
  if (doodle.hidden) return false;
  return true;
}

export const Route = createFileRoute("/api/base44/entities/$entity")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const entity = params.entity;
        if (!ALLOWED_ENTITIES.includes(entity)) return errorResponse("Unknown entity", 404);

        const url = new URL(request.url);
        const where = url.searchParams.get("where");
        const orderBy = url.searchParams.get("orderBy");
        const limit = url.searchParams.get("limit");
        const count = url.searchParams.get("count");
        const idParam = url.searchParams.get("id") || "";

        const db = await getPrisma();
        const model = db[entity];
        if (!model) return errorResponse("Entity not found", 404);

        if (idParam) {
          const item = await model.findUnique({ where: { id: idParam } });
          if (entity === "Doodle") {
            const viewer = await requestUser(request, db);
            if (!canSeeDoodle(item, viewer)) return json(null);
          }
          return json(fromJsonFields(item, JSON_FIELDS[entity] || []));
        }

        const viewer = entity === "Doodle" ? await requestUser(request, db) : null;
        const viewerIsAdmin = isAdminUser(viewer);
        const requestedWhere = where ? JSON.parse(where) : {};

        if (count) {
          const w = { ...requestedWhere };
          if (entity === "Doodle" && !viewerIsAdmin && !(viewer && w.created_by_id === viewer.id)) {
            w.visibility = "public";
            w.hidden = false;
          }
          const n = await model.count({ where: w });
          return json({ count: n });
        }

        const { where: w, orderBy: ob, limit: l } = normaliseFilter(
          requestedWhere,
          orderBy ? { orderBy, limit: limit ? parseInt(limit) : undefined } : undefined
        );
        const safeWhere = { ...w };
        if (entity === "Doodle" && !viewerIsAdmin && !(viewer && safeWhere.created_by_id === viewer.id)) {
          safeWhere.visibility = "public";
          safeWhere.hidden = false;
        }
        const obMap = ob ? { [ob.replace(/^-/, "")]: ob.startsWith("-") ? "desc" : "asc" } : undefined;
        const items = await model.findMany({
          where: safeWhere,
          orderBy: obMap,
          take: l ? parseInt(l) : undefined,
        });
        return json({ items: items.map((i) => fromJsonFields(i, JSON_FIELDS[entity] || [])) });
      },

      POST: async ({ request, params }) => {
        const entity = params.entity;
        if (!ALLOWED_ENTITIES.includes(entity)) return errorResponse("Unknown entity", 404);
        const db = await getPrisma();
        const model = db[entity];
        if (!model) return errorResponse("Entity not found", 404);

        const body = await request.json().catch(() => ({}));
        const data = maskEntityData(entity, toJsonFields(body, JSON_FIELDS[entity] || []));
        if (entity === "ShowcaseDoodle") {
          const viewer = await requestUser(request, db);
          if (!isAdminUser(viewer)) return errorResponse("Forbidden", 403);
        }
        if ((entity === "Doodle" || entity === "GameRecord" || entity === "ShowcaseDoodle") && !data.created_by_id) {
          const auth = request.headers.get("authorization") || "";
          const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
          if (token) {
            const session = await db.Session.findUnique({ where: { token } }).catch(() => null);
            if (session?.userId) data.created_by_id = session.userId;
          }
        }
        const item = await model.create({ data });
        return json(fromJsonFields(item, JSON_FIELDS[entity] || []));
      },

      PATCH: async ({ request, params }) => {
        const entity = params.entity;
        if (!ALLOWED_ENTITIES.includes(entity)) return errorResponse("Unknown entity", 404);
        const db = await getPrisma();
        const model = db[entity];
        if (!model) return errorResponse("Entity not found", 404);

        const url = new URL(request.url);
        const id = url.searchParams.get("id") || url.pathname.split("/").pop();
        const body = await request.json().catch(() => ({}));
        const data = maskEntityData(entity, toJsonFields(body, JSON_FIELDS[entity] || []));
        if (entity === "ShowcaseDoodle") {
          const viewer = await requestUser(request, db);
          if (!isAdminUser(viewer)) return errorResponse("Forbidden", 403);
        }
        if (entity === "Doodle") {
          const viewer = await requestUser(request, db);
          if (!viewer) return errorResponse("Unauthorized", 401);
          const existing = await model.findUnique({ where: { id } });
          if (!existing) return errorResponse("Doodle not found", 404);
          if (existing.created_by_id !== viewer.id && !isAdminUser(viewer)) {
            return errorResponse("Forbidden", 403);
          }
          if (data.visibility !== undefined && !["public", "unlisted", "private"].includes(data.visibility)) {
            return errorResponse("Invalid visibility");
          }
        }
        const item = await model.update({ where: { id }, data });
        return json(fromJsonFields(item, JSON_FIELDS[entity] || []));
      },

      DELETE: async ({ request, params }) => {
        const entity = params.entity;
        if (!ALLOWED_ENTITIES.includes(entity)) return errorResponse("Unknown entity", 404);
        const db = await getPrisma();
        const model = db[entity];
        if (!model) return errorResponse("Entity not found", 404);

        const body = await request.json().catch(() => ({}));
        const where = { ...(body.where || {}) };
        if (entity === "ShowcaseDoodle") {
          const viewer = await requestUser(request, db);
          if (!isAdminUser(viewer)) return errorResponse("Forbidden", 403);
        }
        if (entity === "Doodle") {
          const viewer = await requestUser(request, db);
          if (!viewer) return errorResponse("Unauthorized", 401);
          if (!isAdminUser(viewer)) where.created_by_id = viewer.id;
        }
        const result = await model.deleteMany({ where });
        return json({ count: result.count });
      },
    },
  },
});
