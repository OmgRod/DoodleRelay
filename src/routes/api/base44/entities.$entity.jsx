import { createFileRoute } from "@tanstack/react-router";
import { getPrisma } from "@/lib/prisma.server";
import { createClientFromRequest } from "@base44/sdk";
import { maskProfanity } from "@/lib/profanity";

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
          return json(fromJsonFields(item, JSON_FIELDS[entity] || []));
        }

        if (count) {
          const w = where ? JSON.parse(where) : {};
          const n = await model.count({ where: w });
          return json({ count: n });
        }

        const { where: w, orderBy: ob, limit: l } = normaliseFilter(
          where ? JSON.parse(where) : undefined,
          orderBy ? { orderBy, limit: limit ? parseInt(limit) : undefined } : undefined
        );
        const obMap = ob ? { [ob.replace(/^-/, "")]: ob.startsWith("-") ? "desc" : "asc" } : undefined;
        const items = await model.findMany({
          where: w,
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
        const where = body.where || {};
        const result = await model.deleteMany({ where });
        return json({ count: result.count });
      },
    },
  },
});
