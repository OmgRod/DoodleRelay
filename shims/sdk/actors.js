// shims/sdk/actors.js
// Server-side actor classes (LocalMatchmaker, LocalRelayRoom) + client-side WebSocket actor handles.
// The WebSocket bridge is handled by src/server.js which imports the actor hosts here.

import { ActorHost, LocalActor } from "./actor-runtime.js";
import { randomSuggestion, suggestionForPack } from "../../src/lib/relay/prompts.js";
import { hasProfanity, maskProfanity } from "../../src/lib/profanity.js";
import { EMOJI_PACKS, PROMPT_PACKS } from "../../src/lib/progression.js";
import { scoreGuessMatch } from "../../src/lib/matchScore.js";

const ALLOWED_EMOJIS = new Set(Object.values(EMOJI_PACKS).flatMap((pack) => pack.emojis));
const ALLOWED_PROMPT_PACKS = Object.keys(PROMPT_PACKS);

const QUICK_MIN_PLAYERS = 2;
const QUICK_MAX_PLAYERS = 12;
const QUICK_RESERVATION_MS = 20000;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const PROMPT_SECONDS = 75;
const NO_GUESS = "(no guess)";
const BOT_NAMES = [
  "Inky", "Blot", "Ziggy", "Pixel", "Scribbles",
  "Wanda", "Mochi", "Pip", "Noodle", "Doodle Dan",
];

function freshCode() {
  const bytes = new Uint8Array(8);
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (let i = 0; i < 8; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

/**
 * One room, one key: strips separators and formats `ABCD1234` as `ABCD-1234`
 * so the page URL, the WebSocket path and the actor instance always agree.
 */
export function normalizeRoomCode(roomCode) {
  const raw =
    typeof roomCode === "string"
      ? roomCode
      : roomCode && typeof roomCode === "object"
        ? roomCode.roomCode || roomCode.code || roomCode.key || roomCode.id
        : "";
  const clean = String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!clean) return "DEFAULT";
  if (clean.length === 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return clean;
}

function cleanName(raw) {
  if (typeof raw !== "string") return "";
  return maskProfanity(raw.replace(/\s+/g, " ").trim().slice(0, 16));
}

function cleanProfileImage(raw, fallback = null) {
  if (typeof raw === "string") {
    const value = raw.trim();
    if (value) return value.slice(0, 100000);
  }
  return fallback ?? null;
}

// Only rooms created through "Create a room" or Quick Join are real. Any other
// code opens nothing, so a random URL cannot seat players in a made-up room.
// The registry lives on globalThis so the HTTP routes and the WebSocket server
// always see the same rooms and activity times.
const ROOM_REGISTRY_KEY = Symbol.for("doodleRelay.roomRegistry");
const ROOM_INACTIVE_MS = 30 * 60 * 1000;
const CONN_RATE_WINDOW_MS = 10 * 1000;
const CONN_RATE_LIMIT = 100;
const UNJOINED_TIMEOUT_MS = 10 * 60 * 1000;
const NON_ACTIVITY_TYPES = new Set(["sync", "join", "create", "init", "host", "identify"]);

function roomRegistry() {
  if (!globalThis[ROOM_REGISTRY_KEY]) {
    globalThis[ROOM_REGISTRY_KEY] = { official: new Set(), lastActivity: new Map(), quick: new Map() };
  }
  const reg = globalThis[ROOM_REGISTRY_KEY];
  if (!reg.quick) reg.quick = new Map();
  return reg;
}

// Quick Join rooms are tracked here so matchmaking can top up open rooms
// before it opens another one.
function markQuickRoom(code, patch = {}) {
  const key = normalizeRoomCode(code);
  if (!key || key === "DEFAULT") return null;
  const reg = roomRegistry();
  let room = reg.quick.get(key);
  if (!room) {
    room = {
      code: key,
      createdAt: Date.now(),
      seated: 0,
      humans: 0,
      maxPlayers: QUICK_MAX_PLAYERS,
      phase: "lobby",
      status: "open",
      pending: 0,
      pendingAt: 0,
    };
    reg.quick.set(key, room);
  }
  Object.assign(room, patch);
  return room;
}

function removeQuickRoom(code) {
  const key = normalizeRoomCode(code);
  if (key) roomRegistry().quick.delete(key);
}

function createQuickRoomCode() {
  for (let i = 0; i < 50; i++) {
    const code = safeFreshCode();
    if (!isOfficialRoom(code)) {
      registerRoom(code);
      markQuickRoom(code);
      return code;
    }
  }
  const code = registerRoom(safeFreshCode());
  markQuickRoom(code);
  return code;
}

export function touchRoom(code, ts = Date.now()) {
  const key = normalizeRoomCode(code);
  if (key && key !== "DEFAULT") roomRegistry().lastActivity.set(key, ts);
  return key;
}

function codeHasProfanity(code) {
  const letters = code.replace(/[^A-Za-z]/g, "");
  for (let start = 0; start < letters.length; start++) {
    for (let len = 3; len <= letters.length - start; len++) {
      if (hasProfanity(letters.slice(start, start + len))) return true;
    }
  }
  return false;
}

function safeFreshCode() {
  for (let i = 0; i < 200; i++) {
    const code = freshCode();
    if (!codeHasProfanity(code)) return code;
  }
  return freshCode();
}

export function createOfficialRoom() {
  const official = roomRegistry().official;
  for (let i = 0; i < 50; i++) {
    const code = safeFreshCode();
    if (!official.has(code)) {
      official.add(code);
      touchRoom(code);
      return code;
    }
  }
  const code = safeFreshCode();
  official.add(code);
  touchRoom(code);
  return code;
}

export function registerRoom(code) {
  const key = normalizeRoomCode(code);
  if (key && key !== "DEFAULT") {
    roomRegistry().official.add(key);
    touchRoom(key);
  }
  return key;
}

export function isOfficialRoom(code) {
  const key = normalizeRoomCode(code);
  return key !== "DEFAULT" && roomRegistry().official.has(key);
}

function extractBookPrompt(book) {
  const pages = Array.isArray(book?.pages) ? book.pages : [];
  const promptPage = pages.find(
    (pg) => pg?.kind === "prompt" && typeof pg.text === "string" && pg.text.trim()
  );
  return promptPage ? promptPage.text.trim() : "";
}

function getBookIndexForSeat(seat, turn, seatCount) {
  const n = Math.max(1, seatCount);
  return (seat + (turn || 0)) % n;
}

/** Fisher-Yates shuffle. */
function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

/** Shuffles `base` until no value sits at the same index (a derangement relative to `base`). */
function derangeRelative(base) {
  const a = base.slice();
  for (let tries = 0; tries < 100; tries++) {
    const shuffled = shuffle(a);
    if (shuffled.every((v, i) => v !== base[i])) return shuffled;
  }
  return a.map((_, i) => base[(i + 1) % a.length]);
}

/**
 * Builds two random derangement schedules so every player draws for and guesses
 * every OTHER player exactly once, never themselves, never repeats.
 */
function buildTurnSchedules(seatCount) {
  const n = Math.max(1, seatCount);
  if (n < 2) return { drawSchedule: [[]], guessSchedule: [[]] };
  const baseOffsets = Array.from({ length: n - 1 }, (_, i) => i + 1);
  const drawOffsets = shuffle(baseOffsets);
  const guessOffsets = derangeRelative(drawOffsets);
  const drawSchedule = drawOffsets.map((off) =>
    Array.from({ length: n }, (_, s) => (s + off) % n)
  );
  const guessSchedule = guessOffsets.map((off) =>
    Array.from({ length: n }, (_, s) => (s + off) % n)
  );
  return { drawSchedule, guessSchedule };
}

/**
 * Which book index seat `seat` acts on during `turn`: each book visits every
 * other player once, so a player never draws or guesses their own book.
 */
function getAssignedBook(seat, turn, seatCount) {
  const n = Math.max(1, seatCount);
  const t = Math.max(0, turn || 0);
  let index = (((seat - (t + 1)) % n) + n) % n;
  // Never hand a player their own book, even on an extra closing step.
  if (n > 1 && index === seat) index = (seat + 1) % n;
  return index;
}

/** Number of relay steps: one per other player, plus the optional closing pass. */
function getTotalTurns(seatCount, closingStep) {
  const base = Math.max(0, seatCount - 1);
  return base + (base > 0 && closingStep ? 1 : 0);
}

/** Copies a frame with a small offset for an animation bot's next frame. */
function nudgeStrokes(strokes, dx, dy) {
  return (Array.isArray(strokes) ? strokes : []).map((stroke) => ({
    ...stroke,
    p: (stroke.p || []).map((value, i) =>
      Math.round(Math.max(0, Math.min(1, value + (i % 2 === 0 ? dx : dy))) * 1000) / 1000
    ),
  }));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBotDraw(aiBase, prompt, width = 232, height = 216, steps = 4, retries = 3, style = "any") {
  const fallback = [{ c: 0, s: 1, p: [0.2, 0.5, 0.5, 0.3, 0.8, 0.5] }];
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${aiBase}/draw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, width, height, steps, style }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.warn(`[ai] POST /draw failed (${res.status}): ${body}`);
        return fallback;
      }
      const data = await res.json();
      if (Array.isArray(data.paths) && data.paths.length) {
        return data.paths.map((path) => ({
          c: path.color ?? 0,
          s: path.radius === 3 ? 2 : 1,
          p: (path.points || []).flatMap((pt) => [pt[0] / width, pt[1] / height]),
        }));
      }
      return fallback;
    } catch (err) {
      const isLast = attempt === retries;
      console.warn(`[ai] POST /draw error (attempt ${attempt + 1}/${retries + 1}):`, err);
      if (isLast) return fallback;
      await sleep(1000 * (attempt + 1));
    }
  }
  return fallback;
}

async function fetchBotPrompt(aiBase, exclude) {
  try {
    const url = `${aiBase}/cache/random${exclude ? `?exclude=${encodeURIComponent(exclude)}` : ""}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data = await res.json();
      const text = typeof data?.prompt === "string" ? data.prompt.trim() : "";
      if (text) return maskProfanity(text);
    }
  } catch {
    // Fall back to the local prompt bank when the AI server is unreachable.
  }
  return randomSuggestion(exclude);
}

async function fetchBotGuess(aiBase, book, prevStep, useAI = true) {
  const strokes = prevStep?.strokes || prevStep?.drawing || [];
  // Bots guess from the drawing only. Never fall back to the source prompt:
  // otherwise a bot gets free points by repeating a prompt it already knows.
  const fallback = "A mysterious drawing";
  if (!useAI) return fallback;
  try {
    const res = await fetch(`${aiBase}/guess`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        strokes,
        paths: [],
        width: 232,
        height: 216,
        hints: [],
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(`[ai] POST /guess failed (${res.status}): ${body}`);
      return fallback;
    }
    const data = await res.json();
    const guess = typeof data?.guess === "string" ? data.guess.trim() : "";
    if (guess && guess.toLowerCase() !== "a mysterious doodle" && data?.status !== "disabled") {
      return maskProfanity(guess);
    }
  } catch (err) {
    console.warn("[ai] POST /guess error:", err);
  }
  return fallback;
}

// ── Server-side actor classes ──────────────────────────────────────────────────

class LocalMatchmaker extends LocalActor {
  queue = [];

  async handleConnect(conn) {
    conn.send({ type: "waiting", count: this.queue.length });
  }

  async handleClose(conn) {
    this.queue = this.queue.filter((entry) => entry.connId !== conn.id);
    this.broadcast({ type: "waiting", count: this.queue.length });
  }

  async handleMessage(conn, msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "join") {
      if (!this.queue.some((entry) => entry.connId === conn.id)) {
        this.queue.push({ connId: conn.id, since: Date.now() });
      }
    } else if (msg.type === "leave") {
      this.queue = this.queue.filter((entry) => entry.connId !== conn.id);
    }
    await this.match();
    this.broadcast({ type: "waiting", count: this.queue.length });
  }

  /**
   * Tops up open Quick Join rooms first (fullest room first, so rooms stay busy),
   * then opens new rooms only for the overflow. A room needs at least two players.
   */
  async match() {
    const now = Date.now();
    const live = new Set(this.getConnections().map((c) => c.id));
    this.queue = this.queue.filter((entry) => live.has(entry.connId));
    if (this.queue.length === 0) return;

    const reg = roomRegistry();
    for (const code of Array.from(reg.quick.keys())) {
      if (!reg.official.has(code)) reg.quick.delete(code);
    }

    const rooms = [];
    for (const room of reg.quick.values()) {
      if (room.pending && now - (room.pendingAt || 0) > QUICK_RESERVATION_MS) {
        room.pending = 0;
      }
      if (room.phase !== "lobby" || room.status === "closed") continue;
      rooms.push(room);
    }
    rooms.sort((a, b) => {
      const aCount = (Number(a.seated) || 0) + (Number(a.pending) || 0);
      const bCount = (Number(b.seated) || 0) + (Number(b.pending) || 0);
      if (bCount !== aCount) return bCount - aCount;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    const remaining = this.queue.slice();
    const assignments = new Map();
    const assign = (code, entries) => {
      if (!entries.length) return;
      if (!assignments.has(code)) assignments.set(code, []);
      assignments.get(code).push(...entries);
    };

    // Fill the fullest joinable Quick Join room first, then overflow to the next.
    for (const room of rooms) {
      if (!remaining.length) break;
      const maxPlayers = Math.max(QUICK_MIN_PLAYERS, Number(room.maxPlayers) || QUICK_MAX_PLAYERS);
      const used = (Number(room.seated) || 0) + (Number(room.pending) || 0);
      const free = maxPlayers - used;
      if (free <= 0) continue;
      // Do not seat a lone player in an empty room: two players is the minimum.
      if (used === 0 && remaining.length < QUICK_MIN_PLAYERS) continue;
      const take = remaining.splice(0, Math.min(free, remaining.length));
      if (!take.length) continue;
      room.pending = (Number(room.pending) || 0) + take.length;
      room.pendingAt = now;
      assign(room.code, take);
    }

    // Any overflow opens a new Quick Join room, but only with two or more players.
    while (remaining.length >= QUICK_MIN_PLAYERS) {
      const group = remaining.splice(0, Math.min(QUICK_MAX_PLAYERS, remaining.length));
      const code = createQuickRoomCode();
      const room = markQuickRoom(code, { pending: group.length, pendingAt: now });
      if (room) room.pending = group.length;
      assign(code, group);
    }
    this.queue = remaining;

    const conns = this.getConnections();
    for (const [code, entries] of assignments) {
      for (const entry of entries) {
        const conn = conns.find((c) => c.id === entry.connId);
        if (conn) {
          conn.send({ type: "matched", code, targetConnId: entry.connId });
        }
      }
    }
  }
}

class LocalRelayRoom extends LocalActor {
  _connMeta = new Map();

  state = {
    code: null,
    hostConnId: null,
    hostSeat: 0,
    nextSeatNum: 0,
    players: {},
    seats: [],
    strokes: [],
    phase: "lobby",
    status: "open",
    started: false,
    exists: true,
    closed: false,
    full: false,
    maxPlayers: 12,
    kicked: [],
    mode: "normal",
    rounds: 3,
    round: 1,
    turn: 0,
    totalTurns: 3,
    botAI: false,
    messages: [],
    assignments: {},
    books: [],
    prompts: [],
    seedDrawings: {},
    drafts: {},
    scores: {},
    lastScores: null,
    deadline: 0,
    revealIndex: 0,
    votes: {},
    spotVotes: {},
    reactions: [],
    saboteurSeat: null,
    lastResults: null,
    matchSeq: 0,
    settings: {
      drawSeconds: 60,
      guessSeconds: 45,
      closingStep: false,
      untimed: false,
      invisibleInk: false,
      oneLine: false,
      noUndo: false,
      shakyBrush: false,
      mirrorMode: false,
      cursedTimer: false,
      botStyle: "any",
      promptPack: "default",
      customPrompts: [],
    },
  };

  _botStyle() {
    const style = this.state.settings?.botStyle;
    return style === "lazy" || style === "tryhard" ? style : "any";
  }

  _effectiveDrawSeconds() {
    const s = this.state.settings || {};
    if (!s.untimed && s.cursedTimer) return 18;
    return Math.max(10, Math.min(300, Number(s.drawSeconds) || 60));
  }

  _effectiveGuessSeconds() {
    const s = this.state.settings || {};
    if (!s.untimed && s.cursedTimer) return 15;
    return Math.max(10, Math.min(180, Number(s.guessSeconds) || 45));
  }

  _pickPrompt(exclude = "", seated = null) {
    const s = this.state.settings || {};
    const custom = Array.isArray(s.customPrompts) ? s.customPrompts.filter((p) => typeof p === "string" && p.trim()) : [];
    const bank = custom.length ? custom : null;
    if (bank) {
      for (let i = 0; i < 20; i++) {
        const pick = maskProfanity(bank[Math.floor(Math.random() * bank.length)]);
        if (pick && pick !== exclude) return pick;
      }
      return maskProfanity(bank[0]) || "A mystery doodle";
    }
    void seated;
    return maskProfanity(suggestionForPack(s.promptPack, exclude)) || "A mystery doodle";
  }

  _roomKey() {
    return normalizeRoomCode(this.state?.code || this.roomCode || this.id);
  }

  _noteActivity() {
    touchRoom(this._roomKey());
  }

  /** Keeps the Quick Join room registry in step with the live room state. */
  _syncQuickRoom() {
    const key = this._roomKey();
    const reg = roomRegistry();
    const room = reg.quick.get(key);
    if (!room) return;
    const ordered = this._getOrderedSeatedPlayers();
    const seated = ordered.length;
    const humans = ordered.filter((p) => !p.isBot).length;
    const addedHumans = Math.max(0, humans - (Number(room.humans) || 0));
    if (addedHumans > 0 && room.pending > 0) {
      room.pending = Math.max(0, room.pending - addedHumans);
    }
    room.seated = seated;
    room.humans = humans;
    room.maxPlayers = Number(this.state.maxPlayers) || QUICK_MAX_PLAYERS;
    room.phase = this.state.phase || "lobby";
    room.status = this.state.status || "open";
    room.updatedAt = Date.now();
  }

  _closeConnById(connId) {
    const conn = this.getConnections().find((c) => c.id === connId);
    if (conn && typeof conn.close === "function") {
      try { conn.close(); } catch { /* ignore */ }
    }
  }

  _connMetaFor(connId, now = Date.now()) {
    let meta = this._connMeta.get(connId);
    if (!meta) {
      meta = { connectedAt: now, msgTimes: [] };
      this._connMeta.set(connId, meta);
    }
    return meta;
  }

  // True for connections that spam the server or sit connected without ever
  // joining a seat (silent lurkers / bots). Normal players are not affected.
  _isAbusiveConnection(conn, now) {
    const meta = this._connMeta.get(conn.id);
    if (!meta) return false;
    meta.msgTimes.push(now);
    while (meta.msgTimes.length && now - meta.msgTimes[0] > CONN_RATE_WINDOW_MS) {
      meta.msgTimes.shift();
    }
    if (meta.msgTimes.length > CONN_RATE_LIMIT) return true;
    const player = this.state.players[conn.id];
    const joined = Boolean(player && player.joined && !player.isBot);
    return !joined && now - meta.connectedAt > UNJOINED_TIMEOUT_MS;
  }

  sweepConnections(now = Date.now()) {
    for (const conn of this.getConnections()) {
      const meta = this._connMetaFor(conn.id, now);
      while (meta.msgTimes.length && now - meta.msgTimes[0] > CONN_RATE_WINDOW_MS) {
        meta.msgTimes.shift();
      }
      const player = this.state.players[conn.id];
      const joined = Boolean(player && player.joined && !player.isBot);
      if (!joined && now - meta.connectedAt > UNJOINED_TIMEOUT_MS) {
        this._connMeta.delete(conn.id);
        try { conn.close(); } catch { /* ignore */ }
      }
    }
  }

  _allocateSeatNum() {
    const used = new Set(
      Object.values(this.state.players || {})
        .map((p) => p?.seat)
        .filter((n) => typeof n === "number" && Number.isFinite(n))
    );
    let candidate = Math.max(0, Number(this.state.nextSeatNum) || 0);
    while (used.has(candidate)) candidate += 1;
    this.state.nextSeatNum = candidate + 1;
    return candidate;
  }

  _playerIdentityKeys(conn, msg = {}, player = null) {
    const keys = [conn?.id, msg?.connectionId, msg?.deviceId, msg?.userId];
    if (player) {
      keys.push(player.connId, player.id, player.deviceId, player.userId);
    }
    return keys.filter((key) => key !== undefined && key !== null && String(key)).map(String);
  }

  _isKicked(conn, msg = {}, player = null) {
    const kicked = Array.isArray(this.state.kicked) ? this.state.kicked : [];
    if (!kicked.length) return false;
    const keys = this._playerIdentityKeys(conn, msg, player);
    return keys.some((key) => kicked.includes(key));
  }

  _markKicked(conn, msg = {}, player = null) {
    this.state.kicked = Array.isArray(this.state.kicked) ? this.state.kicked : [];
    for (const key of this._playerIdentityKeys(conn, msg, player)) {
      if (!this.state.kicked.includes(key)) this.state.kicked.push(key);
    }
    if (this.state.kicked.length > 200) {
      this.state.kicked = this.state.kicked.slice(-200);
    }
  }

  _adjustGameAfterRemoval() {
    const seated = this._getOrderedSeatedPlayers();
    const closing = Boolean(this.state.settings?.closingStep);
    if (this.state.phase === "prompts") {
      this.state.totalTurns = getTotalTurns(seated.length, closing);
    } else if (this.state.phase === "turn") {
      const turn = Math.max(0, Number(this.state.turn) || 0);
      const wanted = getTotalTurns(seated.length, closing);
      const oldTotal = Math.max(1, Number(this.state.totalTurns) || 0);
      this.state.totalTurns = Math.max(turn + 1, Math.min(oldTotal, wanted));
    }
  }

  _ensureHost() {
    const players = this.state.players || {};
    const current = this.state.hostConnId && players[this.state.hostConnId];
    if (current && !current.isBot && current.joined) return;

    const firstHuman = Object.values(players).find((p) => !p.isBot && p.joined);
    if (firstHuman) {
      this.state.hostConnId = firstHuman.connId;
    } else if (this.state.phase === "lobby") {
      this.state.hostConnId = null;
    }
  }

  _getOrderedSeatedPlayers() {
    return Object.values(this.state.players || {})
      .filter((p) => p && (p.isBot || (p.joined && cleanName(p.name).length > 0)))
      .sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0));
  }

  buildSnapshot(connId) {
    this._ensureHost();
    const ordered = this._getOrderedSeatedPlayers();
    const seats = ordered.map((p) => ({
      seat: p.seat,
      index: p.seat,
      connId: p.connId || p.id,
      id: p.id || p.connId,
      userId: p.userId || null,
      profileImage: p.profileImage || null,
      name: cleanName(p.name) || (p.isBot ? "Bot" : ""),
      score: p.score ?? 0,
      isHost: Boolean(p.joined && !p.isBot && (p.connId || p.id) === this.state.hostConnId),
      isBot: Boolean(p.isBot || p.bot),
      bot: Boolean(p.isBot || p.bot),
      title: p.equippedTitle || null,
      frame: p.equippedFrame || null,
      ready: Boolean(p.ready),
      done: Boolean(p.done),
    }));

    const hostSeatObj = seats.find((s) => s.connId === this.state.hostConnId) || null;
    const hostSeat = hostSeatObj ? hostSeatObj.seat : 0;

    // Never fall back to seats[0] for an unjoined guest; NameGate requires you === null.
    const you = seats.find((s) => s.connId === connId) || null;
    if (you) {
      you.isSaboteur =
        this.state.mode === "saboteur" &&
        this.state.phase !== "lobby" &&
        this.state.saboteurSeat === you.seat;
      you.spotVote = this.state.spotVotes?.[connId] || null;
    }

    const settings = {
      drawSeconds: 60,
      guessSeconds: 45,
      closingStep: false,
      untimed: false,
      invisibleInk: false,
      oneLine: false,
      noUndo: false,
      shakyBrush: false,
      mirrorMode: false,
      cursedTimer: false,
      botStyle: "any",
      promptPack: "default",
      customPrompts: [],
      ...(this.state.settings || {}),
    };

    const mode = this.state.mode || "normal";
    const animation = mode === "animation";
    const deadline = settings.untimed ? 0 : this.state.deadline;
    const seatedByConn = new Map(ordered.map((p) => [p.connId, p]));
    const draftFor = (seat) => {
      const draft = this.state.drafts?.[seat];
      return Array.isArray(draft?.strokes) ? draft.strokes : [];
    };
    const assignments = {};
    if (this.state.phase === "prompts") {
      for (const s of seats) {
        const p = seatedByConn.get(s.connId);
        if (animation) {
          const seed = this.state.seedDrawings?.[s.seat];
          assignments[s.connId] = {
            kind: "draw",
            turn: -1,
            prompt: "",
            stageLabel: "Frame 1",
            stageValue: "Draw anything you like - it starts the loop",
            deadline,
            done: Boolean(seed || p?.done),
            mine: seed?.strokes || [],
            ar: seed?.ar || 4 / 3,
            draft: draftFor(s.seat),
          };
        } else {
          assignments[s.connId] = {
            kind: "prompt",
            turn: -1,
            deadline,
            done: Boolean(p?.done),
            mine: p?.prompt || "",
          };
        }
      }
    } else if (this.state.phase === "turn" && Array.isArray(this.state.books) && this.state.books.length) {
      const turn = this.state.turn || 0;
      const isDrawTurn = animation || turn % 2 === 0;
      const n = seats.length;
      seats.forEach((s, pos) => {
        const p = seatedByConn.get(s.connId);
        const bookIdx = getAssignedBook(pos, turn, n, this.state.drawSchedule, this.state.guessSchedule);
        const book = this.state.books[bookIdx];
        const prevStep = book?.pages?.[book.pages.length - 1];
        const alreadyDone = prevStep?.turn === turn;
        if (isDrawTurn) {
          const prompt =
            prevStep?.kind === "prompt" || prevStep?.kind === "guess"
              ? prevStep?.text || ""
              : "";
          const shownPrompt = prompt || extractBookPrompt(book) || "A mystery doodle";
          assignments[s.connId] = {
            kind: "draw",
            turn,
            prompt: animation ? "" : shownPrompt,
            stageLabel: animation ? "Redraw it" : "Draw this",
            stageValue: animation
              ? "Copy the frame before, then move it a little"
              : `“${prompt || extractBookPrompt(book) || "…"}”`,
            reference:
              animation && prevStep?.kind === "draw"
                ? prevStep?.drawing || prevStep?.strokes || []
                : null,
            deadline,
            done: Boolean(p?.done || alreadyDone),
            mine: alreadyDone ? prevStep?.drawing || prevStep?.strokes || [] : [],
            ar: prevStep?.ar || 4 / 3,
            draft: draftFor(s.seat),
          };
        } else {
          assignments[s.connId] = {
            kind: "guess",
            turn,
            drawing: prevStep?.strokes || prevStep?.drawing || [],
            strokes: prevStep?.strokes || prevStep?.drawing || [],
            ar: prevStep?.ar || 4 / 3,
            deadline,
            done: Boolean(p?.done || alreadyDone),
            mine: alreadyDone ? prevStep?.text || "" : "",
          };
        }
      });
    }

    const books = this.state.books || [];
    const revealIndex = Math.min(this.state.revealIndex || 0, Math.max(0, books.length - 1));

    // Only expose seated players in snapshot.players to avoid leaking unjoined entries.
    const publicPlayers = {};
    for (const p of ordered) {
      publicPlayers[p.connId] = {
        id: p.id,
        connId: p.connId,
        userId: p.userId || null,
        profileImage: p.profileImage || null,
        name: cleanName(p.name),
        seat: p.seat,
        score: p.score ?? 0,
        isHost: p.connId === this.state.hostConnId && !p.isBot,
        isBot: Boolean(p.isBot),
        done: Boolean(p.done),
      };
    }

    return {
      code: this.state.code || this.id,
      hostConnId: this.state.hostConnId,
      hostSeat,
      phase: this.state.phase,
      status: this.state.status,
      started: this.state.started,
      exists: this.state.exists,
      closed: this.state.closed,
      full: seats.length >= (this.state.maxPlayers || 12),
      maxPlayers: this.state.maxPlayers || 12,
      mode: this.state.mode,
      rounds: this.state.rounds,
      round: this.state.round,
      turn: this.state.turn,
      totalTurns: this.state.totalTurns,
      deadline: this.state.deadline,
      settings,
      players: publicPlayers,
      seats,
      you,
      assignments,
      books,
      prompts: this.state.prompts || [],
      scores: ordered.map((p) => ({ seat: p.seat, points: this.state.scores?.[p.seat] || 0 })),
      lastScores: mode === "score" ? this.state.lastScores || null : null,
      matchSeq: this.state.matchSeq || 0,
      lastResults: this.state.lastResults || null,
      saboteurSeat: this.state.phase === "reveal" ? this.state.saboteurSeat ?? null : null,
      reactions: (this.state.reactions || []).filter((r) => r && Date.now() - (r.ts || 0) < 6000),
      votes: this.state.votes || {},
      spotVotes: Object.values(this.state.spotVotes || {}).reduce((acc, key) => {
        if (typeof key === "string") acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {}),
      reveal: {
        index: revealIndex,
        total: books.length,
        book: books[revealIndex] || null,
      },
    };
  }

  _broadcastPersonalized(lastMsg = null) {
    this._syncQuickRoom();
    for (const c of this.getConnections()) {
      const snap = this.buildSnapshot(c.id);
      const assignment = snap.you ? snap.assignments?.[c.id] || null : null;
      c.send({
        type: "state",
        ok: true,
        exists: true,
        status: "ok",
        connId: c.id,
        hostConnId: this.state.hostConnId,
        ...(lastMsg ? { msg: lastMsg } : {}),
        state: snap,
        room: snap,
        players: snap.seats,
        assignment,
      });
    }
  }

  async handleStart() {
    const saved = await this.storage.get("state");
    if (saved && typeof saved === "object") {
      this.state = {
        ...this.state,
        ...saved,
        exists: true,
        closed: false,
        full: false,
        status: "open",
        started: saved.phase !== "lobby",
        phase: saved.phase || "lobby",
        mode: saved.mode === "untimed" ? "normal" : saved.mode || "normal",
        players: saved.players || {},
        nextSeatNum: Number(saved.nextSeatNum) || 0,
        strokes: Array.isArray(saved.strokes) ? saved.strokes : [],
        messages: Array.isArray(saved.messages) ? saved.messages : [],
        kicked: Array.isArray(saved.kicked) ? saved.kicked : [],
        seedDrawings: saved.seedDrawings && typeof saved.seedDrawings === "object" ? saved.seedDrawings : {},
        drafts: {},
        scores: saved.scores && typeof saved.scores === "object" ? saved.scores : {},
        lastScores: saved.lastScores || null,
        deadline: Number(saved.deadline) || 0,
        revealIndex: Number(saved.revealIndex) || 0,
        votes: saved.votes && typeof saved.votes === "object" ? saved.votes : {},
        spotVotes: saved.spotVotes && typeof saved.spotVotes === "object" ? saved.spotVotes : {},
        reactions: Array.isArray(saved.reactions) ? saved.reactions.slice(-40) : [],
        saboteurSeat: saved.saboteurSeat ?? null,
        lastResults: saved.lastResults || null,
        matchSeq: Number(saved.matchSeq) || 0,
        settings: {
          drawSeconds: 60,
          guessSeconds: 45,
          closingStep: false,
          untimed: saved.mode === "untimed",
          invisibleInk: false,
          oneLine: false,
          noUndo: false,
          shakyBrush: false,
          mirrorMode: false,
          cursedTimer: false,
          botStyle: "any",
          promptPack: "default",
          customPrompts: [],
          ...(saved.settings || {}),
        },
      };
    }
  }

  async handleConnect(conn) {
    this._connMetaFor(conn.id);
    this.state.exists = true;
    this.state.closed = false;
    if (!this.state.status || this.state.status === "closed" || this.state.status === "not_found") {
      this.state.status = "open";
    }
    await this.storage.put("state", this.state);

    const snap = this.buildSnapshot(conn.id);
    const assignment = snap.you ? snap.assignments?.[conn.id] || null : null;

    conn.send({
      type: "state",
      ok: true,
      exists: true,
      status: "ok",
      connId: conn.id,
      hostConnId: this.state.hostConnId,
      state: snap,
      room: snap,
      players: snap.seats,
      assignment,
    });
  }

  async handleClose(conn) {
    this._connMeta.delete(conn.id);
    const existing = this.state.players[conn.id];
    if (existing && !existing.isBot) {
      delete this.state.players[conn.id];
      this._ensureHost();
      this._adjustGameAfterRemoval();
      await this._maybeAdvancePhase();
    }
    this._ensureHost();
    await this.storage.put("state", this.state);
    this._broadcastPersonalized();
  }

  _evaluateScores(seated) {
    const books = this.state.books || [];
    const deltas = {};
    for (const book of books) {
      const pages = book.pages || [];
      for (let j = 2; j < pages.length; j += 2) {
        const caption = pages[j];
        const source = pages[j - 2];
        if (!caption || !source) continue;
        if (caption.kind !== "guess" || (source.kind !== "guess" && source.kind !== "prompt")) continue;
        const result = scoreGuessMatch(source.text, caption.text);
        if (!result.points) continue;
        const drawer = pages[j - 1];
        if (drawer && typeof drawer.seat === "number") {
          deltas[drawer.seat] = (deltas[drawer.seat] || 0) + result.points;
        }
        if (typeof caption.seat === "number") {
          deltas[caption.seat] = (deltas[caption.seat] || 0) + result.points;
        }
      }
    }
    const scores = { ...(this.state.scores || {}) };
    for (const key of Object.keys(deltas)) scores[key] = (scores[key] || 0) + deltas[key];
    this.state.scores = scores;
    this.state.lastScores = {
      deltas: seated.map((p) => ({ seat: p.seat, points: deltas[p.seat] || 0, total: scores[p.seat] || 0 })),
    };
  }

  async _tick() {
    const st = this.state;
    if (!st || (st.phase !== "prompts" && st.phase !== "turn")) return;
    if (!st.deadline || Date.now() < st.deadline) return;
    const seated = this._getOrderedSeatedPlayers();
    if (!seated.length) return;

    if (st.phase === "prompts") {
      for (const p of seated) {
        if (p.done) continue;
        if (st.mode === "animation") {
          if (!st.seedDrawings?.[p.seat]) {
            const draft = st.drafts?.[p.seat];
            st.seedDrawings = st.seedDrawings || {};
            st.seedDrawings[p.seat] = {
              strokes: Array.isArray(draft?.strokes) ? draft.strokes : [],
              ar: Number(draft?.ar) || 4 / 3,
            };
          }
        } else if (!p.prompt) {
          p.prompt = this._pickPrompt("");
        }
        p.done = true;
      }
      await this._maybeAdvancePhase();
    } else if (st.phase === "turn") {
      const n = seated.length;
      const turn = st.turn || 0;
      const isDrawTurn = st.mode === "animation" || turn % 2 === 0;
      for (let pos = 0; pos < n; pos++) {
        const p = seated[pos];
        if (p.done) continue;
        const bookIdx = getAssignedBook(pos, turn, n, st.drawSchedule, st.guessSchedule);
        const book = st.books?.[bookIdx];
        if (book) {
          const lastPage = book.pages[book.pages.length - 1];
          if (!lastPage || lastPage.turn !== turn) {
            if (isDrawTurn) {
              const draft = st.drafts?.[p.seat];
              const strokes = Array.isArray(draft?.strokes) ? draft.strokes : [];
              book.pages.push({
                kind: "draw",
                turn,
                seat: p.seat,
                author: cleanName(p.name) || "Player",
                text: "",
                drawing: strokes,
                strokes,
                ar: Number(draft?.ar) || 4 / 3,
              });
            } else {
              book.pages.push({
                kind: "guess",
                turn,
                seat: p.seat,
                author: cleanName(p.name) || "Player",
                text: NO_GUESS,
              });
            }
          }
        }
        p.done = true;
      }
      await this._maybeAdvancePhase();
    }
    await this.storage.put("state", this.state);
    this._broadcastPersonalized();
  }

  async _maybeAdvancePhase() {
    const seated = this._getOrderedSeatedPlayers();
    if (!seated.length || !seated.every((p) => p.done)) return;

    if (this.state.phase === "prompts") {
      if (this.state.mode === "animation") {
        this.state.books = seated.map((p) => {
          const seed = this.state.seedDrawings?.[p.seat] || { strokes: [], ar: 4 / 3 };
          return {
            ownerSeat: p.seat,
            ownerName: cleanName(p.name) || "Player",
            pages: [
              {
                kind: "draw",
                turn: -1,
                seat: p.seat,
                author: cleanName(p.name) || "Player",
                text: "",
                drawing: seed.strokes || [],
                strokes: seed.strokes || [],
                ar: seed.ar || 4 / 3,
              },
            ],
          };
        });
      } else {
        this.state.books = seated.map((p) => ({
          ownerSeat: p.seat,
          ownerName: cleanName(p.name) || "Player",
          pages: [
            {
              kind: "prompt",
              turn: -1,
              seat: p.seat,
              author: cleanName(p.name) || "Player",
              text: p.prompt || "A mystery doodle",
            },
          ],
        }));
      }
      const firstTurns = this.state.totalTurns ?? getTotalTurns(seated.length, this.state.settings?.closingStep);
      if (firstTurns <= 0) {
        this.state.phase = "reveal";
        this.state.revealIndex = 0;
        this.state.deadline = 0;
        this.state.drafts = {};
        if (this.state.mode === "score") this._evaluateScores(seated);
        return;
      }
      this.state.phase = "turn";
      this.state.turn = 0;
      this.state.drafts = {};
      this.state.deadline =
        this.state.settings?.untimed ? 0 : Date.now() + this._effectiveDrawSeconds() * 1000;
    } else if (this.state.phase === "turn") {
      const nextTurn = (this.state.turn || 0) + 1;
      const targetTurns = this.state.totalTurns ?? getTotalTurns(seated.length, this.state.settings?.closingStep);
      if (nextTurn >= targetTurns) {
        this.state.phase = "reveal";
        this.state.revealIndex = 0;
        this.state.deadline = 0;
        this.state.drafts = {};
        if (this.state.mode === "score") this._evaluateScores(seated);
        return;
      }
      this.state.turn = nextTurn;
      this.state.drafts = {};
      const isDraw = this.state.mode === "animation" || nextTurn % 2 === 0;
      this.state.deadline = this.state.settings?.untimed
        ? 0
        : Date.now() + (isDraw ? this._effectiveDrawSeconds() : this._effectiveGuessSeconds()) * 1000;
    } else {
      return;
    }

    const aiBase = process.env.AI_BASE_URL || "http://127.0.0.1:7865";
    const botStyle = this._botStyle();
    const animation = this.state.mode === "animation";
    const turn = this.state.turn || 0;
    const isDrawTurn = animation || turn % 2 === 0;
    const n = seated.length;

    for (let pos = 0; pos < n; pos++) {
      const p = seated[pos];
      if (p.isBot) {
        p.done = true;
        const bookIdx = getAssignedBook(pos, turn, n, this.state.drawSchedule, this.state.guessSchedule);
        const book = this.state.books?.[bookIdx];
        if (book) {
          const prevStep = book.pages[book.pages.length - 1];
          if (prevStep?.turn === turn) continue;
          if (isDrawTurn) {
            if (animation) {
              const previous = prevStep?.kind === "draw" ? prevStep.strokes || prevStep.drawing || [] : [];
              const dx = (Math.random() - 0.5) * 0.06;
              const dy = (Math.random() - 0.5) * 0.06;
              const strokes = previous.length
                ? nudgeStrokes(previous, dx, dy)
                : await fetchBotDraw(aiBase, "a friendly doodle", 232, 216, 4, 3, botStyle);
              book.pages.push({
                kind: "draw",
                turn,
                seat: p.seat,
                author: cleanName(p.name) || "Bot",
                text: "",
                drawing: strokes,
                strokes,
                ar: prevStep?.ar || 4 / 3,
              });
            } else if (prevStep?.kind !== "draw") {
              const prompt = prevStep?.text || extractBookPrompt(book) || "a friendly doodle";
              const strokes = await fetchBotDraw(aiBase, prompt, 232, 216, 4, 3, botStyle);
              book.pages.push({
                kind: "draw",
                turn,
                seat: p.seat,
                author: cleanName(p.name) || "Bot",
                text: "",
                drawing: strokes,
                strokes,
                ar: 4 / 3,
              });
            }
          } else if (prevStep?.kind === "draw") {
            const guessText = await fetchBotGuess(aiBase, book, prevStep, true);
            book.pages.push({
              kind: "guess",
              turn,
              seat: p.seat,
              author: cleanName(p.name) || "Bot",
              text: guessText,
            });
          }
        }
      } else {
        p.done = false;
      }
    }
  }

  _buildMatchResults(seated) {
    const books = this.state.books || [];
    const counts = {};
    const bump = (seat, key) => {
      if (typeof seat !== "number") return;
      counts[seat] = counts[seat] || { prompts: 0, drawings: 0, promptIntact: 0 };
      counts[seat][key] = (counts[seat][key] || 0) + 1;
    };
    const wordSet = (text) =>
      new Set(
        String(text || "")
          .toLowerCase()
          .replace(/[^a-z0-9 ]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 2)
      );
    for (const book of books) {
      const pages = book.pages || [];
      const originPrompt = pages.find((p) => p.kind === "prompt")?.text || extractBookPrompt(book) || "";
      const originWords = wordSet(originPrompt);
      const originOwner = typeof book.ownerSeat === "number" ? book.ownerSeat : null;
      for (const page of pages) {
        if (page.kind === "prompt") bump(page.seat, "prompts");
        if (page.kind === "draw") bump(page.seat, "drawings");
      }
      const guesses = pages.filter((p) => p.kind === "guess");
      const lastGuess = guesses[guesses.length - 1];
      if (originOwner !== null && originPrompt && lastGuess) {
        const words = wordSet(lastGuess.text);
        const kept = [...originWords].some((w) => words.has(w));
        if (kept) bump(originOwner, "promptIntact");
      }
    }
    const voteCounts = { drawing: {}, guess: {} };
    const votesReceived = {};
    for (const category of ["drawing", "guess"]) {
      const votes = this.state.votes?.[category] || {};
      for (const target of Object.values(votes)) {
        const seat = Number(target);
        if (!Number.isFinite(seat)) continue;
        voteCounts[category][seat] = (voteCounts[category][seat] || 0) + 1;
        votesReceived[seat] = (votesReceived[seat] || 0) + 1;
      }
    }
    const winnerFor = (category) => {
      const tally = voteCounts[category];
      let bestSeat = null;
      let bestCount = 0;
      for (const [seat, count] of Object.entries(tally)) {
        if (count > bestCount) {
          bestCount = count;
          bestSeat = Number(seat);
        }
      }
      if (bestSeat === null) return { category, winnerSeat: null, winnerName: "", count: 0, tie: false };
      const tie = Object.values(tally).filter((c) => c === bestCount).length > 1;
      const person = seated.find((p) => p.seat === bestSeat);
      return { category, winnerSeat: bestSeat, winnerName: cleanName(person?.name) || "Someone", count: bestCount, tie };
    };
    const winners = { drawing: winnerFor("drawing"), guess: winnerFor("guess") };
    const winnerSeats = new Set(
      [winners.drawing.winnerSeat, winners.guess.winnerSeat].filter((seat) => seat !== null)
    );
    const scoreDeltas = this.state.mode === "score" ? this.state.lastScores?.deltas || [] : [];
    const rewards = seated.map((p) => {
      const c = counts[p.seat] || { prompts: 0, drawings: 0, promptIntact: 0 };
      const scoreRow = scoreDeltas.find((row) => row.seat === p.seat);
      return {
        seat: p.seat,
        name: cleanName(p.name) || "Player",
        userId: p.userId || null,
        counts: {
          prompts: c.prompts || 0,
          drawings: c.drawings || 0,
          promptIntact: c.promptIntact || 0,
          votes: votesReceived[p.seat] || 0,
        },
        scorePoints: Math.max(0, Math.round(Number(scoreRow?.points) || 0)),
        crown: winnerSeats.has(p.seat) ? 1 : 0,
        isWinner: winnerSeats.has(p.seat),
      };
    });
    const botSeats = new Set(seated.filter((p) => p.isBot).map((p) => p.seat));
    const botPages = [];
    books.forEach((book, bookIndex) => {
      (book.pages || []).forEach((page, pageIndex) => {
        if (page.kind === "draw" && botSeats.has(page.seat)) botPages.push(`${bookIndex}:${pageIndex}`);
      });
    });
    const spotTally = {};
    for (const key of Object.values(this.state.spotVotes || {})) {
      if (typeof key === "string") spotTally[key] = (spotTally[key] || 0) + 1;
    }
    let topSpotKey = null;
    let topSpotCount = 0;
    for (const [key, count] of Object.entries(spotTally)) {
      if (count > topSpotCount) {
        topSpotKey = key;
        topSpotCount = count;
      }
    }
    return {
      id: String(this.state.matchSeq || 1),
      mode: this.state.mode || "normal",
      saboteurSeat: this.state.saboteurSeat ?? null,
      winners,
      rewards,
      spot: {
        botPages,
        voteCounts: spotTally,
        topKey: topSpotKey,
        topCount: topSpotCount,
        topWasBot: topSpotKey ? botPages.includes(topSpotKey) : false,
      },
    };
  }

  async handleMessage(conn, msg) {
    if (!msg || typeof msg !== "object") return;
    const now = Date.now();
    this._connMetaFor(conn.id, now);
    if (this._isAbusiveConnection(conn, now)) {
      this._connMeta.delete(conn.id);
      this._closeConnById(conn.id);
      return;
    }
    const isHost = conn.id === this.state.hostConnId;
    if (msg.type !== "sync" && this._isKicked(conn, msg)) {
      conn.send({ type: "kicked", message: "The host removed you from this room." });
      return;
    }
    const beforeTick = `${this.state.phase}:${this.state.turn}:${this.state.deadline}`;
    await this._tick();
    const tickProgressed = beforeTick !== `${this.state.phase}:${this.state.turn}:${this.state.deadline}`;
    const actingPlayer = this.state.players[conn.id];
    const isJoinedPlayer = Boolean(actingPlayer && actingPlayer.joined && !actingPlayer.isBot);
    if (isJoinedPlayer && !NON_ACTIVITY_TYPES.has(msg.type)) this._noteActivity();
    if (tickProgressed) this._noteActivity();

    if (msg.type === "sync") {
      const snap = this.buildSnapshot(conn.id);
      conn.send({
        type: "state",
        ok: true,
        exists: true,
        status: "ok",
        connId: conn.id,
        hostConnId: this.state.hostConnId,
        state: snap,
        room: snap,
        players: snap.seats,
        assignment: snap.you ? snap.assignments?.[conn.id] || null : null,
      });
      return;
    }

    if (msg.type === "create" || msg.type === "init" || msg.type === "host") {
      this.state.code = normalizeRoomCode(msg.code || this.state.code || this.id);
      this.state.phase = "lobby";
      this.state.status = "open";
      this.state.started = false;
      this.state.exists = true;
      this.state.closed = false;
      this.state.full = false;
      if (msg.mode) this.state.mode = msg.mode;
      if (msg.maxPlayers) this.state.maxPlayers = msg.maxPlayers;
      if (msg.rounds) {
        this.state.rounds = msg.rounds;
        this.state.totalTurns = msg.rounds;
      }
      if (msg.settings && typeof msg.settings === "object") {
        this.state.settings = { ...this.state.settings, ...msg.settings };
      }
      const existing = this.state.players[conn.id];
      const name = cleanName(msg.player?.name || msg.name || existing?.name || "Host");
      this.state.players[conn.id] = {
        ...(existing || {}),
        id: conn.id,
        connId: conn.id,
        seat: typeof existing?.seat === "number" ? existing.seat : this._allocateSeatNum(),
        profileImage: cleanProfileImage(msg.player?.profileImage ?? msg.profileImage, existing?.profileImage),
        name,
        joined: true,
        score: existing?.score ?? 0,
        isHost: true,
        isBot: false,
        bot: false,
        ready: true,
        done: false,
      };
      this.state.hostConnId = conn.id;
    } else if (msg.type === "join") {
      const name = cleanName(msg.player?.name ?? msg.name ?? "");
      const existing = this.state.players[conn.id];

      // Do not seat an unjoined guest with no name; let NameGate handle it.
      if (!name && !existing?.joined) {
        const snap = this.buildSnapshot(conn.id);
        conn.send({
          type: "state",
          ok: true,
          exists: true,
          status: "ok",
          connId: conn.id,
          hostConnId: this.state.hostConnId,
          state: snap,
          room: snap,
          players: snap.seats,
          assignment: null,
        });
        return;
      }

      const seat = typeof existing?.seat === "number" ? existing.seat : this._allocateSeatNum();
      this.state.players[conn.id] = {
        ...(existing || {}),
        id: conn.id,
        connId: conn.id,
        seat,
        deviceId: msg.deviceId || existing?.deviceId || null,
        userId: msg.userId || existing?.userId || null,
        equippedTitle: msg.equippedTitle ?? existing?.equippedTitle ?? null,
        equippedFrame: msg.equippedFrame ?? existing?.equippedFrame ?? null,
        profileImage: cleanProfileImage(msg.player?.profileImage ?? msg.profileImage, existing?.profileImage),
        name: name || existing?.name || "",
        joined: true,
        score: existing?.score ?? 0,
        isBot: false,
        bot: false,
        ready: true,
        done: existing?.done ?? false,
      };
      this._ensureHost();
    } else if (msg.type === "identify") {
      const { deviceId, name: rawName } = msg || {};
      if (deviceId) {
        const oldKey = Object.keys(this.state.players).find(
          (k) => this.state.players[k]?.deviceId === deviceId && k !== conn.id && !this.state.players[k]?.isBot
        );
        if (oldKey) {
          const oldSeat = this.state.players[oldKey]?.seat;
          delete this.state.players[oldKey];
          const oldConn = this.getConnections().find((c) => c.id === oldKey);
          if (oldConn) {
            try { oldConn.close(); } catch { /* ignore */ }
          }
          if (typeof oldSeat === "number" && this.state.players[conn.id]) {
            this.state.players[conn.id].seat = oldSeat;
          }
        }
      }
      const existing = this.state.players[conn.id];
      const name = cleanName(rawName ?? existing?.name ?? "");
      this.state.players[conn.id] = {
        ...(existing || {}),
        id: conn.id,
        connId: conn.id,
        seat: typeof existing?.seat === "number" ? existing.seat : this._allocateSeatNum(),
        deviceId: deviceId || existing?.deviceId || null,
        profileImage: cleanProfileImage(msg.profileImage, existing?.profileImage),
        name,
        joined: Boolean(name),
        score: existing?.score ?? 0,
        isBot: false,
        bot: false,
        ready: true,
        done: existing?.done ?? false,
      };
      this._ensureHost();
    } else if (msg.type === "add_bot") {
      if (!isHost || this.state.phase !== "lobby") return;
      const seatedCount = this._getOrderedSeatedPlayers().length;
      if (seatedCount >= (this.state.maxPlayers || 12)) return;
      const botId = `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const botCount = Object.values(this.state.players).filter((p) => p.isBot).length + 1;
      const used = new Set(
        Object.values(this.state.players)
          .filter((p) => p.isBot)
          .map((p) => p.name)
      );
      const botName = cleanName(msg.name) || BOT_NAMES.find((n) => !used.has(n)) || `Bot ${botCount}`;
      this.state.players[botId] = {
        id: botId,
        connId: botId,
        seat: this._allocateSeatNum(),
        name: botName,
        joined: true,
        score: 0,
        isHost: false,
        isBot: true,
        bot: true,
        ready: true,
        done: false,
      };
    } else if (msg.type === "remove_bot") {
      if (!isHost || this.state.phase !== "lobby") return;
      const targetKey = Object.keys(this.state.players).find(
        (k) => this.state.players[k]?.isBot && this.state.players[k]?.seat === Number(msg.seat)
      );
      if (targetKey) {
        delete this.state.players[targetKey];
      }
    } else if (msg.type === "mode") {
      if (!isHost || this.state.phase !== "lobby") return;
      const nextMode = msg.mode || "normal";
      if (!["normal", "score", "animation", "saboteur", "spotbot"].includes(nextMode)) return;
      this.state.mode = nextMode;
      this.state.scores = {};
      this.state.lastScores = null;
    } else if (msg.type === "settings") {
      if (!isHost || this.state.phase !== "lobby") return;
      const clampNum = (value, min, max, fallback) => {
        const n = Math.round(Number(value));
        return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
      };
      const flag = (key) =>
        msg[key] !== undefined ? Boolean(msg[key]) : Boolean(this.state.settings[key]);
      const current = this.state.settings || {};
      let customPrompts = current.customPrompts || [];
      if (msg.customPrompts !== undefined) {
        const raw = Array.isArray(msg.customPrompts)
          ? msg.customPrompts
          : typeof msg.customPrompts === "string"
            ? msg.customPrompts.split(/[\n,]+/)
            : [];
        customPrompts = raw
          .map((p) => maskProfanity(String(p || "").replace(/\s+/g, " ").trim().slice(0, 80)))
          .filter(Boolean)
          .slice(0, 30);
      }
      const botStyle = ["lazy", "tryhard", "any"].includes(msg.botStyle)
        ? msg.botStyle
        : current.botStyle || "any";
      const promptPack = ALLOWED_PROMPT_PACKS.includes(msg.promptPack)
        ? msg.promptPack
        : current.promptPack || "default";
      this.state.settings = {
        drawSeconds: clampNum(msg.drawSeconds, 10, 300, current.drawSeconds ?? 60),
        guessSeconds: clampNum(msg.guessSeconds, 10, 180, current.guessSeconds ?? 45),
        closingStep: flag("closingStep"),
        untimed: flag("untimed"),
        invisibleInk: flag("invisibleInk"),
        oneLine: flag("oneLine"),
        noUndo: flag("noUndo"),
        shakyBrush: flag("shakyBrush"),
        mirrorMode: flag("mirrorMode"),
        cursedTimer: flag("cursedTimer"),
        botStyle,
        promptPack,
        customPrompts,
      };
    } else if (msg.type === "reaction") {
      if (this.state.phase !== "reveal") return;
      const emoji = String(msg.emoji || "");
      if (!ALLOWED_EMOJIS.has(emoji)) return;
      const acting = this.state.players?.[conn.id] || null;
      const seat = typeof acting?.seat === "number" ? acting.seat : null;
      const actorPlayer = this._getOrderedSeatedPlayers().find((p) => p.seat === seat);
      this.state.reactions = Array.isArray(this.state.reactions) ? this.state.reactions : [];
      this.state.reactions.push({
        id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        emoji,
        seat,
        name: cleanName(actorPlayer?.name || acting?.name) || "Someone",
        ts: Date.now(),
      });
      this.state.reactions = this.state.reactions.slice(-40);
    } else if (msg.type === "vote") {
      if (this.state.phase !== "reveal") return;
      const category = msg.category === "guess" ? "guess" : msg.category === "drawing" ? "drawing" : null;
      const targetSeat = Number(msg.targetSeat);
      if (!category || !Number.isFinite(targetSeat)) return;
      const wantedKind = category === "drawing" ? "draw" : "guess";
      const validTarget = (this.state.books || []).some((book) =>
        (book.pages || []).some((page) => page.kind === wantedKind && page.seat === targetSeat)
      );
      if (!validTarget) return;
      this.state.votes = this.state.votes && typeof this.state.votes === "object" ? this.state.votes : {};
      this.state.votes[category] = this.state.votes[category] || {};
      this.state.votes[category][conn.id] = targetSeat;
    } else if (msg.type === "spot_vote") {
      if (this.state.phase !== "reveal" || this.state.mode !== "spotbot") return;
      const bookIndex = Math.trunc(Number(msg.bookIndex));
      const pageIndex = Math.trunc(Number(msg.pageIndex));
      if (!Number.isFinite(bookIndex) || !Number.isFinite(pageIndex)) return;
      const book = (this.state.books || [])[bookIndex];
      const page = book?.pages?.[pageIndex];
      if (!page || page.kind !== "draw") return;
      this.state.spotVotes = this.state.spotVotes && typeof this.state.spotVotes === "object" ? this.state.spotVotes : {};
      this.state.spotVotes[conn.id] = `${bookIndex}:${pageIndex}`;
    } else if (msg.type === "kick") {
      if (!isHost) return;
      const targetSeat = Number(msg.seat);
      if (!Number.isFinite(targetSeat)) return;
      const targetKey = Object.keys(this.state.players || {}).find(
        (key) => key !== conn.id && this.state.players[key]?.seat === targetSeat
      );
      if (!targetKey) return;
      const target = this.state.players[targetKey];
      const targetConnId = target.connId || targetKey;
      const targetConn = this.getConnections().find(
        (c) => c.id === targetConnId || c.id === targetKey
      );
      this._markKicked({ id: targetConnId }, {}, target);
      delete this.state.players[targetKey];
      if (target?.seat !== undefined && this.state.drafts) delete this.state.drafts[target.seat];
      this._ensureHost();
      if (targetConn) {
        targetConn.send({ type: "kicked", message: "The host removed you from this room." });
        if (typeof targetConn.close === "function") targetConn.close();
      }
      this._adjustGameAfterRemoval();
      await this._maybeAdvancePhase();
    } else if (msg.type === "stroke") {
      this.state.strokes.push(msg.stroke);
    } else if (msg.type === "clear") {
      this.state.strokes = [];
    } else if (msg.type === "phase" || msg.type === "start") {
      if (!isHost) return;
      const seated = this._getOrderedSeatedPlayers();
      if (seated.length < 2) return;
      this.state.phase = msg.phase || "prompts";
      this.state.status = "playing";
      this.state.started = true;
      this.state.turn = 0;
      this.state.deadline = this.state.settings?.untimed ? 0 : Date.now() + PROMPT_SECONDS * 1000;
      this.state.books = [];
      this.state.revealIndex = 0;
      this.state.seedDrawings = {};
      this.state.drafts = {};
      this.state.lastScores = null;
      this.state.votes = {};
      this.state.spotVotes = {};
      this.state.reactions = [];
      this.state.lastResults = null;
      this.state.matchSeq = (Number(this.state.matchSeq) || 0) + 1;
      this.state.saboteurSeat = null;
      if (this.state.mode === "saboteur" && seated.length >= 2) {
        const pool = seated.filter((p) => !p.isBot);
        const pickFrom = pool.length ? pool : seated;
        this.state.saboteurSeat = pickFrom[Math.floor(Math.random() * pickFrom.length)].seat;
      }
      const schedules = buildTurnSchedules(seated.length);
      this.state.drawSchedule = schedules.drawSchedule;
      this.state.guessSchedule = schedules.guessSchedule;
      this.state.totalTurns = getTotalTurns(seated.length, this.state.settings?.closingStep);
      const promptBase = process.env.AI_BASE_URL || "http://127.0.0.1:7865";
      const botStyle = this._botStyle();
      const customOrPack =
        (Array.isArray(this.state.settings?.customPrompts) && this.state.settings.customPrompts.length > 0) ||
        (this.state.settings?.promptPack && this.state.settings.promptPack !== "default");
      if (this.state.mode === "animation") {
        for (const p of seated) {
          if (p.isBot) {
            p.done = true;
            const strokes = await fetchBotDraw(promptBase, "a friendly doodle", 232, 216, 4, 1, botStyle);
            this.state.seedDrawings[p.seat] = { strokes, ar: 4 / 3 };
          } else {
            p.done = false;
            p.prompt = "";
          }
        }
      } else {
        let lastBotPrompt = "";
        for (const p of seated) {
          if (p.isBot) {
            p.done = true;
            if (!p.prompt) {
              p.prompt = customOrPack
                ? this._pickPrompt(lastBotPrompt)
                : await fetchBotPrompt(promptBase, lastBotPrompt);
              lastBotPrompt = p.prompt;
            }
          } else {
            p.done = false;
            p.prompt = "";
          }
        }
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "prompt") {
      if (this.state.phase !== "prompts" || this.state.mode === "animation") return;
      const player = this.state.players[conn.id];
      if (player?.joined) {
        player.done = true;
        player.prompt =
          maskProfanity(String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 80)) || "A mystery doodle";
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "draft") {
      const player = this.state.players[conn.id];
      const drafting =
        player?.joined &&
        !player.done &&
        ((this.state.phase === "prompts" && this.state.mode === "animation") ||
          (this.state.phase === "turn" && (this.state.mode === "animation" || (this.state.turn || 0) % 2 === 0)));
      if (drafting) {
        this.state.drafts = this.state.drafts || {};
        this.state.drafts[player.seat] = {
          strokes: Array.isArray(msg.strokes) ? msg.strokes : [],
          ar: Number(msg.ar) || 4 / 3,
        };
      }
      return;
    } else if (msg.type === "submit_drawing") {
      if (msg.turn !== undefined && Number(msg.turn) !== Number(this.state.turn || 0)) return;
      const seated = this._getOrderedSeatedPlayers();
      const pos = seated.findIndex((p) => p.connId === conn.id);
      const player = this.state.players[conn.id];
      if (pos >= 0 && player?.joined) {
        const turn = this.state.turn || 0;
        if (this.state.phase === "prompts" && this.state.mode === "animation") {
          this.state.seedDrawings = this.state.seedDrawings || {};
          if (!this.state.seedDrawings[player.seat]) {
            const strokes = Array.isArray(msg.strokes) ? msg.strokes : [];
            this.state.seedDrawings[player.seat] = { strokes, ar: Number(msg.ar) || 4 / 3 };
          }
          player.done = true;
        } else if (
          this.state.phase === "turn" &&
          (this.state.mode === "animation" || turn % 2 === 0)
        ) {
          const bookIdx = getAssignedBook(pos, turn, seated.length, this.state.drawSchedule, this.state.guessSchedule);
          const book = this.state.books?.[bookIdx];
          if (book) {
            const lastPage = book.pages[book.pages.length - 1];
            if (!lastPage || lastPage.turn !== turn) {
              const strokes = Array.isArray(msg.strokes) ? msg.strokes : [];
              book.pages.push({
                kind: "draw",
                turn,
                seat: player.seat,
                author: cleanName(player.name) || "Player",
                text: "",
                drawing: strokes,
                strokes,
                ar: Number(msg.ar) || 4 / 3,
              });
            }
          }
          player.done = true;
          if (this.state.drafts?.[player.seat]) delete this.state.drafts[player.seat];
        }
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "bot_draw") {
      if (!isHost || this.state.phase !== "turn") return;
      if (msg.turn !== undefined && Number(msg.turn) !== Number(this.state.turn || 0)) return;
      const seated = this._getOrderedSeatedPlayers();
      const pos = seated.findIndex((p) => p.isBot && p.seat === msg.seat);
      const botPlayer = pos >= 0 ? seated[pos] : null;
      if (botPlayer) {
        const turn = this.state.turn || 0;
        const bookIdx = getAssignedBook(pos, turn, seated.length, this.state.drawSchedule, this.state.guessSchedule);
        const book = this.state.books?.[bookIdx];
        if (book) {
          const lastPage = book.pages[book.pages.length - 1];
          if (!lastPage || lastPage.turn !== turn) {
            const strokes = Array.isArray(msg.strokes) ? msg.strokes : [];
            book.pages.push({
              kind: "draw",
              turn,
              seat: botPlayer.seat,
              author: cleanName(botPlayer.name) || "Bot",
              text: "",
              drawing: strokes,
              strokes,
              ar: Number(msg.ar) || 4 / 3,
            });
          }
        }
        botPlayer.done = true;
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "submit_guess") {
      if (this.state.phase !== "turn" || this.state.mode === "animation") return;
      if (msg.turn !== undefined && Number(msg.turn) !== Number(this.state.turn || 0)) return;
      const seated = this._getOrderedSeatedPlayers();
      const pos = seated.findIndex((p) => p.connId === conn.id);
      const player = this.state.players[conn.id];
      if (pos >= 0 && player?.joined) {
        const turn = this.state.turn || 0;
        const bookIdx = getAssignedBook(pos, turn, seated.length, this.state.drawSchedule, this.state.guessSchedule);
        const book = this.state.books?.[bookIdx];
        if (book && !player.done) {
          const lastPage = book.pages[book.pages.length - 1];
          if (lastPage?.kind === "draw" && (lastPage.turn === undefined || lastPage.turn === turn)) {
            book.pages.push({
              kind: "guess",
              turn,
              seat: player.seat,
              author: cleanName(player.name) || "Player",
              text:
                maskProfanity(String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 80)) ||
                "A doodle",
            });
          }
        }
        player.done = true;
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "reveal") {
      if (!isHost || this.state.phase !== "reveal") return;
      const last = Math.max(0, (this.state.books || []).length - 1);
      const idx = Math.round(Number(msg.index));
      this.state.revealIndex = Number.isFinite(idx) ? Math.max(0, Math.min(last, idx)) : 0;
    } else if (msg.type === "next_reveal") {
      if (!isHost || this.state.phase !== "reveal") return;
      const nextIdx = (this.state.revealIndex || 0) + 1;
      if (nextIdx >= (this.state.books || []).length) {
        this.state.lastResults = this._buildMatchResults(this._getOrderedSeatedPlayers());
        this.state.phase = "lobby";
        this.state.status = "open";
        this.state.started = false;
        this.state.turn = 0;
        this.state.deadline = 0;
        this.state.books = [];
        this.state.prompts = [];
        this.state.seedDrawings = {};
        this.state.drafts = {};
        this.state.revealIndex = 0;
        this.state.votes = {};
        this.state.spotVotes = {};
        this.state.reactions = [];
        this.state.saboteurSeat = null;
        for (const p of Object.values(this.state.players || {})) {
          p.done = false;
          p.prompt = "";
        }
      } else {
        this.state.revealIndex = nextIdx;
      }
    } else if (msg.type === "bot_ai") {
      if (!isHost) return;
      this.state.botAI = Boolean(msg.enabled);
    } else if (msg.type === "chat" || msg.type === "guess") {
      this.state.messages.push({
        ...msg,
        text: typeof msg.text === "string" ? maskProfanity(msg.text) : msg.text,
        connId: conn.id,
        ts: Date.now(),
      });
    }

    await this.storage.put("state", this.state);
    this._broadcastPersonalized(msg);
  }
}

// ── Server-side actor host factory ─────────────────────────────────────────────

export function createServerActors() {
  const matchmakerHost = new ActorHost(LocalMatchmaker, "matchmaker");
  const relayRoomHosts = new Map();

  function getRelayRoomHost(roomCode = "DEFAULT") {
    const key = normalizeRoomCode(roomCode);
    let host = relayRoomHosts.get(key);
    if (!host) {
      host = new ActorHost(LocalRelayRoom, `relay-room:${key}`, { roomCode: key });
      relayRoomHosts.set(key, host);
    }
    return host;
  }

  // Closes spam/unjoined connections, and removes rooms that had no real player
  // activity for 30 minutes. Normal players send game actions or the game
  // advances turns, so their rooms stay alive.
  function sweepRooms() {
    const now = Date.now();
    const reg = roomRegistry();
    for (const key of Array.from(reg.official)) {
      const host = relayRoomHosts.get(key);
      if (host) {
        for (const entry of host.instances.values()) {
          if (typeof entry.actor.sweepConnections === "function") {
            entry.actor.sweepConnections(now);
          }
        }
      }
      if (!reg.lastActivity.has(key)) {
        reg.lastActivity.set(key, now);
        continue;
      }
      if (now - reg.lastActivity.get(key) < ROOM_INACTIVE_MS) continue;
      if (host) {
        for (const entry of host.instances.values()) {
          for (const socket of Array.from(entry.sockets.values())) {
            try {
              socket._deliver({
                type: "error",
                code: "room_not_found",
                message: "That room expired after being inactive.",
              });
              socket.close();
            } catch { /* ignore */ }
          }
        }
        relayRoomHosts.delete(key);
      }
      reg.official.delete(key);
      reg.lastActivity.delete(key);
      reg.quick.delete(key);
    }
    for (const key of Array.from(reg.quick.keys())) {
      if (!reg.official.has(key)) reg.quick.delete(key);
    }
    for (const key of Array.from(relayRoomHosts.keys())) {
      if (!reg.official.has(key)) relayRoomHosts.delete(key);
    }
  }

  return {
    Matchmaker: matchmakerHost,
    RelayRoom: getRelayRoomHost,
    sweepRooms,
  };
}

// ── Client-side actor handle (WebSocket) ───────────────────────────────────────

function createWebSocketActorHandle(url) {
  let ws = null;
  const listeners = new Set();
  let closed = false;
  let connectPromise = null;
  let reconnectTimer = null;

  function connect() {
    if (connectPromise) return connectPromise;
    connectPromise = new Promise((resolve, reject) => {
      ws = new WebSocket(url);
      ws.onopen = () => {
        closed = false;
        resolve(handle);
      };
      ws.onerror = (err) => {
        closed = true;
        reject(err);
      };
      ws.onmessage = (event) => {
        let msg;
        try { msg = JSON.parse(event.data); } catch { return; }
        for (const fn of listeners) fn(msg);
      };
      ws.onclose = () => {
        ws = null;
        if (!closed) {
          reconnectTimer = setTimeout(() => {
            connectPromise = null;
            connect().catch(() => {});
          }, 2000);
        }
      };
    });
    return connectPromise;
  }

  const handle = {
    key: url,
    async connect() {
      await connect();
      return handle;
    },
    subscribe(fn) {
      listeners.add(fn);
      connect();
      return {
        unsubscribe() {
          listeners.delete(fn);
        },
      };
    },
    send(msg) {
      if (closed) return;
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify(msg));
      } else {
        connect().then(() => {
          if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
        });
      }
    },
    close() {
      closed = true;
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      if (ws) { ws.close(); ws = null; }
      connectPromise = null;
    },
  };

  return handle;
}

// ── Client-side actors binding ─────────────────────────────────────────────────

export function createBrowserActors() {
  const baseUrl = (typeof window !== "undefined" && window.location)
    ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`
    : "ws://localhost:3000";

  function getRelayRoomHandle(roomCode = "DEFAULT") {
    const key = normalizeRoomCode(roomCode);
    const url = `${baseUrl}/api/actors/relay/${key}`;
    return createWebSocketActorHandle(url);
  }

  const Matchmaker = (key = "default") => {
    const url = `${baseUrl}/api/actors/matchmaker/${key}`;
    return createWebSocketActorHandle(url);
  };
  Matchmaker.get = (key = "default") => {
    const url = `${baseUrl}/api/actors/matchmaker/${key}`;
    return createWebSocketActorHandle(url);
  };
  Matchmaker.connect = (key = "default") => {
    const url = `${baseUrl}/api/actors/matchmaker/${key}`;
    return createWebSocketActorHandle(url);
  };

  const RelayRoom = (roomCode = "DEFAULT") => {
    const handle = getRelayRoomHandle(roomCode);
    handle.get = (instanceKey = roomCode) => getRelayRoomHandle(instanceKey);
    handle.connect = (instanceKey = roomCode) => getRelayRoomHandle(instanceKey);
    handle.room = (instanceKey = roomCode) => getRelayRoomHandle(instanceKey);
    return handle;
  };
  RelayRoom.get = (roomCode = "DEFAULT") => getRelayRoomHandle(roomCode);
  RelayRoom.connect = (roomCode = "DEFAULT") => getRelayRoomHandle(roomCode);
  RelayRoom.room = (roomCode = "DEFAULT") => getRelayRoomHandle(roomCode);

  return {
    Matchmaker,
    RelayRoom,
  };
}
