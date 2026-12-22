import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { OWNER_EMAIL, PERMISSION_IDS, can } from "@/lib/permissions";

const AR = 4 / 3;

const STROKE_SCHEMA = {
  type: "object",
  properties: {
    paths: {
      type: "array",
      items: {
        type: "object",
        properties: {
          color: { type: "integer" },
          size: { type: "integer" },
          points: {
            type: "array",
            items: { type: "array", items: { type: "number" } },
          },
        },
        required: ["color", "size", "points"],
      },
    },
  },
  required: ["paths"],
};

function clamp(value, min, max) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function unit(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;
}

/** Turns whatever the model returned into the app's { c, s, p } stroke format. */
function toStrokes(raw) {
  const paths = Array.isArray(raw?.paths) ? raw.paths : [];
  const out = [];
  let budget = 900;
  for (const path of paths.slice(0, 40)) {
    if (budget <= 0) break;
    const points = Array.isArray(path?.points) ? path.points : [];
    const p = [];
    for (const point of points) {
      if (budget <= 0) break;
      if (!Array.isArray(point) || point.length < 2) continue;
      const x = unit(point[0]);
      const y = unit(point[1]);
      if (x === null || y === null) continue;
      p.push(x, y);
      budget -= 1;
    }
    if (p.length >= 4) out.push({ c: clamp(path.color, 0, 6, 0), s: clamp(path.size, 0, 2, 1), p });
  }
  return out;
}

function buildPrompt(prompt) {
  return [
    "You are the doodle planner for a party drawing game. A bot player has to draw this with a marker pen, quickly, the way a person would:",
    `"${prompt}"`,
    "",
    "Plan the drawing as a small set of pen paths.",
    "Rules:",
    "- Coordinates run 0 to 1: x left to right, y top to bottom. Keep every point between 0.08 and 0.92.",
    "- It must be immediately recognisable as the subject: outline the main shape, then add one to three simple details (eyes, wheels, windows, a stem). Recognisable beats artistic.",
    "- 4 to 14 paths. Each path is one continuous pen stroke with 2 to 40 points in drawing order.",
    "- Close an outline by repeating its first point at the end.",
    "- Straight-ish things (legs, boxes) take 2 to 4 points. Round things (heads, wheels) take 8 to 16 points around the curve.",
    "- No shading, no hatching, no text, no letters, no arrows, no frame.",
    "- One subject, centred, filling most of the frame.",
    "- color: 0 ink (outline, use this by default), 1 pink, 2 orange, 3 yellow, 4 mint, 5 blue, 6 purple. Use ink for outlines and at most one accent colour.",
    "- size: 1 normal, 2 thick (only for the main outline if you want it bold).",
  ].join("\n");
}

/**
 * Plans a bot's doodle for a prompt: an AI-drawn set of pen paths that a person
 * could plausibly have drawn, cached so the same prompt is only ever generated once.
 */
export const planBotDoodle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ prompt: z.string().min(1).max(80) }))
  .handler(async ({ data, context }) => {
    // AI doodles cost credits, so only a signed-in account with the permission
    // gets them. Everyone else falls back to the room's built-in drawings.
    if (!can(context.user, "bot_ai")) return { strokes: [], ar: AR };
    const base44 = context.getBase44();
    const key = data.prompt.toLowerCase().replace(/\s+/g, " ").trim();
    if (!key) return { strokes: [], ar: AR };

    const cached = await base44.asServiceRole.entities.DoodleCache
      .filter({ prompt_key: key }, { limit: 1 })
      .catch(() => null);
    const hit = cached?.items?.[0] || (Array.isArray(cached) ? cached[0] : null);
    if (hit && Array.isArray(hit.strokes) && hit.strokes.length) {
      return { strokes: hit.strokes, ar: hit.ar || AR };
    }

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: buildPrompt(data.prompt),
      response_json_schema: STROKE_SCHEMA,
    }).catch(() => null);

    const strokes = toStrokes(result);
    if (!strokes.length) return { strokes: [], ar: AR };

    await base44.asServiceRole.entities.DoodleCache
      .create({ prompt_key: key, strokes, ar: AR })
      .catch(() => null);

    return { strokes, ar: AR };
  });

/** Everything the admin panel shows: usage numbers, every player and recent games. */
export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false };
    const service = context.getBase44().asServiceRole;

    const [users, games, recentGames, doodles, cached] = await Promise.all([
      service.entities.User.list("-created_date", 200),
      service.entities.GameRecord.count({}),
      service.entities.GameRecord.list("-created_date", 12),
      service.entities.Doodle.count({}),
      service.entities.DoodleCache.count({}),
    ]);

    const players = Array.isArray(users) ? users : users?.items || [];
    const recent = Array.isArray(recentGames) ? recentGames : recentGames?.items || [];

    return {
      ok: true,
      stats: {
        players: players.length,
        games: Number(games) || 0,
        doodles: Number(doodles) || 0,
        aiDoodles: Number(cached) || 0,
      },
      players: players.map((player) => ({
        id: player.id,
        name: player.full_name || "",
        email: player.email || "",
        role: player.role || "user",
        permissions: Array.isArray(player.permissions) ? player.permissions : [],
      })),
      recentGames: recent.map((game) => ({
        id: game.id,
        code: game.room_code || "",
        player: game.player_name || "",
        players: Number(game.players) || 0,
        rounds: Number(game.rounds) || 0,
        when: game.created_date || null,
      })),
    };
  });

/** Grants or removes one permission on another player. Nobody edits their own. */
export const setUserPermission = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      userId: z.string().min(1),
      permission: z.string().min(1).max(40),
      enabled: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    const me = context.user;
    if (!can(me, "manage_players")) {
      return { ok: false, message: "You can't change permissions." };
    }
    if (!PERMISSION_IDS.includes(data.permission)) {
      return { ok: false, message: "Unknown permission." };
    }
    if (data.userId === me.id && String(me.email || "").toLowerCase() !== OWNER_EMAIL) {
      return { ok: false, message: `Your own permissions are locked — email ${OWNER_EMAIL}.` };
    }

    const service = context.getBase44().asServiceRole;
    const target = await service.entities.User.get(data.userId).catch(() => null);
    if (!target) return { ok: false, message: "That player no longer exists." };

    const current = Array.isArray(target.permissions) ? target.permissions : [];
    const permissions = data.enabled
      ? [...new Set([...current, data.permission])]
      : current.filter((item) => item !== data.permission);

    await service.entities.User.update(data.userId, { permissions });
    return { ok: true, permissions };
  });