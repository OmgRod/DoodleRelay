import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { PERMISSION_IDS, can, isAdmin, isOwner } from "@/lib/permissions";
import { getPrisma } from "@/lib/prisma.server";
import { hasProfanity } from "@/lib/profanity";
import { approveQrLogin } from "@/lib/qr-login.server";

const AR = 4 / 3;
const ARCHIVE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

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

function pathHex(path) {
  const hex = typeof path?.hex === "string" ? path.hex.trim() : "";
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : null;
}

/** Turns whatever the model returned into the app's { c, s, p } stroke format. */
function toStrokes(raw) {
  const paths = Array.isArray(raw?.paths) ? raw.paths : [];
  const out = [];
  let budget = 400;
  for (const path of paths.slice(0, 20)) {
    if (budget <= 0) break;
    const p = [];
    if (Array.isArray(path?.points)) {
      for (const point of path.points) {
        if (budget <= 0) break;
        if (!Array.isArray(point) || point.length < 2) continue;
        const x = unit(point[0]);
        const y = unit(point[1]);
        if (x === null || y === null) continue;
        p.push(x, y);
        budget -= 1;
      }
    } else if (Array.isArray(path?.p)) {
      for (let i = 0; i + 1 < path.p.length && budget > 0; i += 2) {
        const x = unit(path.p[i]);
        const y = unit(path.p[i + 1]);
        if (x === null || y === null) continue;
        p.push(x, y);
        budget -= 1;
      }
    }
    if (p.length >= 4) {
      const hex = pathHex(path);
      out.push({
        c: clamp(path.color ?? path.c ?? 0, 0, 7),
        s: clamp(path.size ?? path.s ?? 1, 0, 2),
        p,
        ...(hex ? { hex } : {}),
      });
    }
  }
  return out;
}

function pathsToStrokes(paths, width = 232, height = 216) {
  const out = [];
  for (const path of (Array.isArray(paths) ? paths : []).slice(0, 80)) {
    const pts = Array.isArray(path?.points) ? path.points : [];
    const p = [];
    for (const point of pts) {
      if (!Array.isArray(point) || point.length < 2) continue;
      const x = unit(Number(point[0]) / width);
      const y = unit(Number(point[1]) / height);
      if (x === null || y === null) continue;
      p.push(x, y);
    }
    if (p.length >= 4) {
      const hex = pathHex(path);
      out.push({
        c: clamp(path.color ?? path.c ?? 0, 0, 7),
        s: path.radius === 3 ? 2 : 1,
        p,
        ...(hex ? { hex } : {}),
      });
    }
  }
  return out;
}

function buildPrompt(prompt) {
  return [
    "You draw a single, instantly recognisable doodle with a marker pen, the way a person would at a party.",
    `"${prompt}"`,
    "",
    "Rules:",
    "- Coordinates run 0 to 1: x left to right, y top to bottom. Keep every point between 0.1 and 0.9.",
    "- One subject, centred, filling most of the frame. Recognisable beats artistic.",
    "- 3 to 8 paths only. Each path is one continuous pen stroke with 2 to 20 points, in drawing order.",
    "- Close an outline by repeating its first point at the end.",
    "- Big, simple shapes: a circle is a circle, a box is a box. No pre-made symbols, no clip art.",
    "- No shading, no hatching, no text, no letters, no arrows, no frame, no extra detail.",
    "- color: 0 ink (outline, default), 1 pink, 2 orange, 3 yellow, 4 mint, 5 blue, 6 purple. Use ink for outlines and at most one accent colour.",
    "- size: 1 normal, 2 thick (only for the main outline).",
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

    // Prefer the local AI server: its neural model is trained on public player
    // doodles. If it is not reachable, fall back to the cached/LLM drawings.
    const aiBase = process.env.AI_BASE_URL || "http://127.0.0.1:7865";
    try {
      const res = await fetch(`${aiBase}/draw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: data.prompt, width: 232, height: 216, style: "any" }),
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const drawn = await res.json();
        const strokes = pathsToStrokes(drawn.paths, Number(drawn.width) || 232, Number(drawn.height) || 216);
        if (strokes.length) return { strokes, ar: AR };
      }
    } catch {
      // AI server not available: use the existing fallback below.
    }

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

/** Everything the admin panel shows: usage numbers, players (searchable + paginated) and recent games. */
export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({
    q: z.string().optional(),
    page: z.coerce.number().min(1).default(1),
    pageSize: z.coerce.number().min(1).max(100).default(50),
  }))
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false };
    const service = context.getBase44().asServiceRole;
    const q = (data.q || "").trim();
    const page = Math.max(1, Number(data.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(data.pageSize) || 50));
    const skip = (page - 1) * pageSize;

    const where = q
      ? {
          OR: [
            { email: { contains: q } },
            { full_name: { contains: q } },
          ],
        }
      : {};

    const [users, total, games, recentGames, doodles, cached] = await Promise.all([
      service.entities.User.filter(where, { orderBy: "-created_date", limit: pageSize, skip }),
      service.entities.User.count(where),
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
        players: Number(total) || 0,
        games: Number(games) || 0,
        doodles: Number(doodles) || 0,
        aiDoodles: Number(cached) || 0,
      },
      players: players.map((player) => ({
        id: player.id,
        name: player.full_name || "",
        email: player.email || "",
        role: player.role || "user",
        profileImage: player.profileImage || null,
        permissions: Array.isArray(player.permissions) ? player.permissions : [],
      })),
      total: Number(total) || 0,
      page,
      pageSize,
      hasMore: skip + players.length < Number(total),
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

/** Grants, revokes or changes a role on another player. Nobody edits their own. */
export const setUserRole = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      userId: z.string().min(1),
      role: z.enum(["user", "admin", "banned"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const me = context.user;
    if (!can(me, "manage_players") && !isAdmin(me)) {
      return { ok: false, message: "You can't change roles." };
    }
    if (data.userId === me.id && !isOwner(me)) {
      return { ok: false, message: "Your own role is locked." };
    }

    const service = context.getBase44().asServiceRole;
    const target = await service.entities.User.get(data.userId).catch(() => null);
    if (!target) return { ok: false, message: "That player no longer exists." };

    await service.entities.User.update(data.userId, { role: data.role });
    if (data.role === "banned") {
      await service.entities.Session.deleteMany({ where: { userId: data.userId } }).catch(() => {});
    }
    return { ok: true, role: data.role };
  });

/** Removes a player and everything they drew. Owners and admins only. */
export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ userId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const me = context.user;
    if (!can(me, "manage_players") && !isAdmin(me)) {
      return { ok: false, message: "You can't delete players." };
    }
    if (data.userId === me.id && !isOwner(me)) {
      return { ok: false, message: "You can't delete yourself." };
    }

    const service = context.getBase44().asServiceRole;
    const target = await service.entities.User.get(data.userId).catch(() => null);
    if (!target) return { ok: false, message: "That player no longer exists." };

    await service.entities.Doodle.deleteMany({ where: { created_by_id: data.userId } });
    await service.entities.GameRecord.deleteMany({ where: { created_by_id: data.userId } });
    await service.entities.User.deleteMany({ where: { id: data.userId } });
    return { ok: true };
  });

export const deleteDoodle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ doodleId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const me = context.user;
    const service = context.getBase44().asServiceRole;

    let doodle;
    try {
      doodle = await service.entities.Doodle.get(data.doodleId);
    } catch (err) {
      console.error("deleteDoodle lookup error:", data.doodleId, err);
      return { ok: false, message: "Failed to look up doodle." };
    }

    if (!doodle) {
      return { ok: false, message: `Doodle not found (${data.doodleId}).` };
    }

    const isCreator = doodle.created_by_id === me.id;
    if (!isCreator && !can(me, "admin_panel")) {
      return { ok: false, message: "You can't remove that doodle." };
    }

    await service.entities.Doodle.deleteMany({ id: data.doodleId });
    return { ok: true };
  });

export const DOODLE_VISIBILITIES = ["public", "unlisted", "private"];

/** Change who can see one doodle. Only its owner or an admin may change it. */
export const setDoodleVisibility = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      doodleId: z.string().min(1),
      visibility: z.enum(["public", "unlisted", "private"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const me = context.user;
    const service = context.getBase44().asServiceRole;
    const doodle = await service.entities.Doodle.get(data.doodleId).catch(() => null);
    if (!doodle) return { ok: false, message: "Doodle not found." };
    const isCreator = doodle.created_by_id === me.id;
    if (!isCreator && !can(me, "admin_panel")) {
      return { ok: false, message: "You can't change that doodle." };
    }
    await service.entities.Doodle.update(doodle.id, { visibility: data.visibility });
    return { ok: true, visibility: data.visibility };
  });

/** The signed-in user's own doodles, newest first, paginated. */
export const listMyDoodles = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(
    z.object({
      page: z.coerce.number().min(1).default(1),
      pageSize: z.coerce.number().min(1).max(100).default(24),
    }),
  )
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const page = Math.max(1, Number(data.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(data.pageSize) || 24));
    const skip = (page - 1) * pageSize;

    const [doodles, total] = await Promise.all([
      service.entities.Doodle.filter(
        { created_by_id: context.user.id, NOT: { visibility: "ai_only" } },
        { orderBy: "-created_date", limit: pageSize, skip },
      ),
      service.entities.Doodle.count({ created_by_id: context.user.id, NOT: { visibility: "ai_only" } }),
    ]);

    const items = Array.isArray(doodles) ? doodles : doodles?.items || [];
    return {
      doodles: items.map((d) => ({
        id: d.id,
        created_by_id: d.created_by_id,
        prompt: d.prompt,
        strokes: d.strokes,
        ar: d.ar,
        created_date: d.created_date,
        room_code: d.room_code,
        player_name: d.player_name,
        hidden: !!d.hidden,
        visibility: d.visibility || "public",
      })),
      total: Number(total) || 0,
      page,
      pageSize,
      hasMore: skip + items.length < Number(total),
    };
  });

const parseStrokes = (s) => {
  if (typeof s !== "string") return s || [];
  try { return JSON.parse(s); } catch { return []; }
};

/** The signed-in user's liked doodles, newest like first. Private to the user. */
export const listMyLikedDoodles = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const me = context.user;
    const db = await getPrisma();
    const likes = await db.DoodleLike.findMany({
      where: { userId: me.id },
      orderBy: { created_at: "desc" },
      take: 200,
    });
    const ids = likes.map((l) => l.doodleId);
    if (!ids.length) return { doodles: [] };

    const [doodles, showcases] = await Promise.all([
      db.Doodle.findMany({ where: { id: { in: ids } } }),
      db.ShowcaseDoodle.findMany({ where: { id: { in: ids } } }),
    ]);
    const byId = new Map(doodles.map((d) => [d.id, d]));
    for (const s of showcases) if (!byId.has(s.id)) byId.set(s.id, s);
    const admin = isAdmin(me);

    const items = [];
    for (const like of likes) {
      const d = byId.get(like.doodleId);
      if (!d || d.hidden) continue;
      if (d.visibility === "ai_only") continue;
      if (d.visibility === "private" && d.created_by_id !== me.id && !admin) continue;
      items.push({
        id: d.id,
        created_by_id: d.created_by_id || null,
        prompt: d.prompt,
        guess: d.guess || null,
        strokes: parseStrokes(d.strokes),
        ar: d.ar || AR,
        created_date: d.created_date,
        room_code: d.room_code || null,
        player_name: d.player_name || null,
        visibility: d.visibility || "public",
        liked_at: like.created_at,
      });
    }
    return { doodles: items };
  });

/** Deletes the signed-in user's account and everything they drew. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const me = context.user;
    const service = context.getBase44().asServiceRole;

    await service.entities.Doodle.deleteMany({ where: { created_by_id: me.id } });
    await service.entities.GameRecord.deleteMany({ where: { created_by_id: me.id } });
    await service.entities.Follow.deleteMany({ where: { followerId: me.id } });
    await service.entities.Follow.deleteMany({ where: { followingId: me.id } });
    await service.entities.GameInvite.deleteMany({ where: { fromUserId: me.id } });
    await service.entities.GameInvite.deleteMany({ where: { toUserId: me.id } });
    await service.entities.Notification.deleteMany({ where: { userId: me.id } });
    await service.entities.Notification.deleteMany({ where: { actorId: me.id } });
    await service.entities.Session.deleteMany({ where: { userId: me.id } });
    await service.entities.UserEmail.deleteMany({ where: { userId: me.id } });
    await service.entities.OAuthAccount.deleteMany({ where: { userId: me.id } });
    await service.entities.PasskeyCredential.deleteMany({ where: { userId: me.id } });
    await service.entities.TotpCredential.deleteMany({ where: { userId: me.id } });
    await service.entities.User.deleteMany({ where: { id: me.id } });

    return { ok: true };
  });

/** Archive (temporarily take down) a reported doodle so only admins can see it. */
export const archiveDoodle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      targetId: z.string().min(1),
      targetType: z.enum(["doodle", "user"]).default("doodle"),
      reason: z.string().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    try {
      if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
      const service = context.getBase44().asServiceRole;
      const now = new Date();
      const expiresAt = new Date(Date.now() + ARCHIVE_TTL_MS);

      const doodle =
        data.targetType === "doodle"
          ? await service.entities.Doodle.get(data.targetId).catch(() => null)
          : null;
      const snapshot = doodle
        ? { prompt: doodle.prompt, strokes: doodle.strokes, player_name: doodle.player_name, ar: doodle.ar }
        : { reason: data.reason };

      const existing = await service.entities.Report.filter(
        { targetType: data.targetType, targetId: data.targetId },
        { orderBy: "-created_at", limit: 1 },
      );
      const report = Array.isArray(existing) ? existing : existing?.items || [];
      const target = report[0];

      if (target) {
        await service.entities.Report.update(target.id, {
          status: "archived",
          action: "takedown",
          archived_at: now,
          expires_at: expiresAt,
          snapshot,
          reason: data.reason || target.reason || "",
        });
      } else {
        await service.entities.Report.create({
          targetType: data.targetType,
          targetId: data.targetId,
          reason: data.reason || "Taken down by admin",
          reporterId: context.user.id,
          status: "archived",
          action: "takedown",
          archived_at: now,
          expires_at: expiresAt,
          snapshot,
        });
      }

      if (doodle) {
        await service.entities.Doodle.update(data.targetId, { hidden: true });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err?.message || "Failed to take down doodle" };
    }
  });

/** Put a taken-down doodle back up for everyone. */
export const restoreDoodle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ reportId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    const service = context.getBase44().asServiceRole;
    const report = await service.entities.Report.get(data.reportId).catch(() => null);
    if (!report || report.status !== "archived") {
      return { ok: false, message: "Archived report not found." };
    }

    if (report.targetType === "doodle") {
      await service.entities.Doodle.update(report.targetId, { hidden: false });
    }
    await service.entities.Report.update(data.reportId, {
      status: "resolved",
      action: "restore",
      expires_at: null,
    });
    return { ok: true };
  });

/** Permanently delete an archived doodle and its report. */
export const deleteArchived = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ reportId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    const service = context.getBase44().asServiceRole;
    const report = await service.entities.Report.get(data.reportId).catch(() => null);
    if (!report || report.status !== "archived") {
      return { ok: false, message: "Archived report not found." };
    }

    if (report.targetType === "doodle") {
      await service.entities.Doodle.deleteMany({ where: { id: report.targetId } });
    }
    await service.entities.Report.deleteMany({ where: { id: data.reportId } });
    return { ok: true };
  });

/** Remove archives whose 2-week expiry has passed (deletes the content too). */
async function expireArchives(service) {
  const now = new Date();
  const expired = await service.entities.Report.filter(
    { status: "archived", expires_at: { lt: now } },
    { orderBy: "-created_at", limit: 500 },
  );
  const items = Array.isArray(expired) ? expired : expired?.items || [];
  const doodleIds = items
    .filter((r) => r.targetType === "doodle" && r.action === "takedown")
    .map((r) => r.targetId);
  const reportIds = items.map((r) => r.id);
  if (doodleIds.length) {
    await service.entities.Doodle.deleteMany({ where: { id: { in: doodleIds } } });
  }
  if (reportIds.length) {
    await service.entities.Report.deleteMany({ where: { id: { in: reportIds } } });
  }
}

/** Lists open and archived reports with pagination and search. */
export const adminReports = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(
    z.object({
      q: z.string().optional(),
      page: z.coerce.number().min(1).default(1),
      pageSize: z.coerce.number().min(1).max(100).default(50),
      tab: z.enum(["open", "archived"]).default("open"),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false };
    const service = context.getBase44().asServiceRole;
    await expireArchives(service);

    const q = (data.q || "").trim();
    const tab = data.tab || "open";
    const page = Math.max(1, Number(data.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(data.pageSize) || 50));
    const skip = (page - 1) * pageSize;

    const where = {
      status: tab === "archived" ? "archived" : "open",
      ...(q ? { reason: { contains: q } } : {}),
    };

    const [reports, total, archivedCount] = await Promise.all([
      service.entities.Report.filter(where, { orderBy: "-created_at", limit: pageSize, skip }),
      service.entities.Report.count(where),
      service.entities.Report.count({ status: "archived" }),
    ]);

    const items = Array.isArray(reports) ? reports : reports?.items || [];
    return {
      ok: true,
      tab,
      reports: items.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        reason: r.reason || "",
        status: r.status,
        action: r.action,
        reporterId: r.reporterId,
        created_at: r.created_at,
        archived_at: r.archived_at,
        expires_at: r.expires_at,
        snapshot: r.snapshot,
      })),
      total: Number(total) || 0,
      archivedCount: Number(archivedCount) || 0,
      page,
      pageSize,
      hasMore: skip + items.length < Number(total),
    };
  });

/** Deletes one recorded game from the admin overview. */
export const deleteGameRecord = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ gameId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    const service = context.getBase44().asServiceRole;
    await service.entities.GameRecord.deleteMany({ where: { id: data.gameId } });
    return { ok: true };
  });

/** Deletes every recorded game from the admin overview. */
export const clearGameRecords = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({}))
  .handler(async ({ context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    const service = context.getBase44().asServiceRole;
    await service.entities.GameRecord.deleteMany({ where: {} });
    return { ok: true };
  });

/** Lets an admin edit a doodle's prompt and guess text. Syncs showcase mirror rows too. */
export const adminUpdateDoodle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      doodleId: z.string().min(1),
      prompt: z.string().trim().min(1).max(80),
      guess: z.string().trim().max(80).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    const db = await getPrisma();
    const existing = await db.Doodle.findUnique({ where: { id: data.doodleId } });
    if (!existing) return { ok: false, message: "Doodle not found." };
    const guess = data.guess ? data.guess : null;

    const doodle = await db.Doodle.update({
      where: { id: data.doodleId },
      data: { prompt: data.prompt, guess },
    });

    if (existing.room_code === "SHOWCASE") {
      await db.ShowcaseDoodle.updateMany({
        where: { prompt: existing.prompt },
        data: { prompt: data.prompt, ...(guess ? { guess } : {}) },
      });
    }

    return { ok: true, prompt: doodle.prompt, guess: doodle.guess };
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
    if (data.userId === me.id && !isOwner(me)) {
      return { ok: false, message: "Your own permissions are locked." };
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

// ── Admin AI training doodles (visibility "ai_only": hidden from the site, used by the AI server) ──

const ADMIN_TRAINING_STROKE = z.object({
  c: z.coerce.number().int().min(0).max(7),
  s: z.coerce.number().int().min(0).max(2),
  p: z.array(z.number().finite()).min(4).max(2000),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

/** Saves an admin-drawn doodle as AI training data only. Never shown to normal players. */
export const saveTrainingDoodle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      prompt: z.string().trim().min(1).max(80),
      strokes: z.array(ADMIN_TRAINING_STROKE).min(1).max(400),
      ar: z.number().min(0.5).max(2).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    if (hasProfanity(data.prompt)) {
      return { ok: false, message: "Please keep the prompt clean - remove offensive words." };
    }
    const db = await getPrisma();
    const doodle = await db.Doodle.create({
      data: {
        prompt: data.prompt,
        strokes: data.strokes,
        ar: data.ar || AR,
        room_code: "ADMIN_AI",
        player_name: context.user.full_name || "Admin",
        turn: 0,
        hidden: false,
        visibility: "ai_only",
        created_by_id: context.user.id,
      },
    });
    return {
      ok: true,
      item: {
        id: doodle.id,
        prompt: doodle.prompt,
        strokes: data.strokes,
        ar: doodle.ar || AR,
        player_name: doodle.player_name,
        created_date: doodle.created_date,
      },
    };
  });

/** Lists admin AI training doodles, newest first. */
export const listTrainingDoodles = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ limit: z.coerce.number().min(1).max(100).default(60) }))
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, items: [] };
    const db = await getPrisma();
    const rows = await db.Doodle.findMany({
      where: { visibility: "ai_only" },
      orderBy: { created_date: "desc" },
      take: Math.max(1, Number(data.limit) || 60),
    });
    return {
      ok: true,
      items: rows.map((d) => ({
        id: d.id,
        prompt: d.prompt,
        strokes: parseStrokes(d.strokes),
        ar: d.ar || AR,
        player_name: d.player_name,
        created_date: d.created_date,
      })),
    };
  });

/** Deletes one admin AI training doodle. */
export const deleteTrainingDoodle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ doodleId: z.string().min(1).max(100) }))
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    const db = await getPrisma();
    const existing = await db.Doodle.findUnique({ where: { id: data.doodleId } });
    if (!existing || existing.visibility !== "ai_only") {
      return { ok: false, message: "Training doodle not found." };
    }
    await db.Doodle.delete({ where: { id: data.doodleId } });
    return { ok: true };
  });

function aiServerUrl() {
  return process.env.AI_BASE_URL || "http://127.0.0.1:7865";
}

/** Current AI model status, read from the AI server. */
export const adminAiStatus = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    try {
      const res = await fetch(`${aiServerUrl()}/health`, {
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) return { ok: false, message: `AI server answered ${res.status}.` };
      const data = await res.json();
      return {
        ok: true,
        model: data.model || {},
        cachedEntries: Number(data.cached_entries) || 0,
        indexedTokens: Number(data.indexed_tokens) || 0,
      };
    } catch {
      return { ok: false, message: "AI server is not reachable." };
    }
  });

/** Asks the AI server to rebuild its model from the database now (no restart needed). */
export const adminAiRetrain = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    try {
      const res = await fetch(`${aiServerUrl()}/retrain`, {
        method: "POST",
        signal: AbortSignal.timeout(180000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, message: data.error || `AI server answered ${res.status}.` };
      return {
        ok: !!data.ok,
        busy: !!data.busy,
        message: data.error || "",
        stats: data.stats || null,
      };
    } catch {
      return { ok: false, message: "AI server is not reachable, or training took too long." };
    }
  });

/** Draws a custom prompt with the AI server so an admin can see the result. */
export const adminAiPreview = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ prompt: z.string().trim().min(1).max(80) }))
  .handler(async ({ data, context }) => {
    if (!can(context.user, "admin_panel")) return { ok: false, message: "Admins only." };
    try {
      const res = await fetch(`${aiServerUrl()}/draw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: data.prompt, width: 232, height: 216, style: "any" }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return { ok: false, message: `AI server answered ${res.status}.` };
      const drawn = await res.json();
      const strokes = pathsToStrokes(drawn.paths, Number(drawn.width) || 232, Number(drawn.height) || 216);
      return {
        ok: true,
        prompt: data.prompt,
        strokes,
        ar: AR,
        source: drawn.source || "procedural",
        mode: drawn.mode || "procedural",
      };
    } catch {
      return { ok: false, message: "AI server is not reachable." };
    }
  });
/** Approves a pending retro QR sign-in while signed in on the main site. */
export const approveQrLoginRequest = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ token: z.string().regex(/^[a-f0-9]{48}$/) }))
  .handler(async ({ data, context }) => {
    const result = approveQrLogin(data.token, context.user.id);
    if (!result.ok) {
      throw Object.assign(new Error(result.error || "This sign-in request expired."), { status: 400 });
    }
    return { ok: true, email: context.user.email || "" };
  });
