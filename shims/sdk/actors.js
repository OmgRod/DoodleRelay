// shims/sdk/actors.js
// Server-side actor classes (LocalMatchmaker, LocalRelayRoom) + client-side WebSocket actor handles.
// The WebSocket bridge is handled by src/server.js which imports the actor hosts here.

import { ActorHost, LocalActor } from "./actor-runtime.js";
import { randomSuggestion } from "../../src/lib/relay/prompts.js";
import { maskProfanity } from "../../src/lib/profanity.js";

const SOLO_WAIT_MS = 12000;
const GROUP_SIZE = 8;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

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

// Only rooms created through "Create a room" or Quick Join are real. Any other
// code opens nothing, so a random URL cannot seat players in a made-up room.
const officialRooms = new Set();

export function createOfficialRoom() {
  for (let i = 0; i < 50; i++) {
    const code = freshCode();
    if (!officialRooms.has(code)) {
      officialRooms.add(code);
      return code;
    }
  }
  const code = freshCode();
  officialRooms.add(code);
  return code;
}

export function registerRoom(code) {
  const key = normalizeRoomCode(code);
  if (key && key !== "DEFAULT") officialRooms.add(key);
  return key;
}

export function isOfficialRoom(code) {
  const key = normalizeRoomCode(code);
  return key !== "DEFAULT" && officialRooms.has(key);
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBotDraw(aiBase, prompt, width = 232, height = 216, steps = 4, retries = 3) {
  const fallback = [{ c: 0, s: 1, p: [0.2, 0.5, 0.5, 0.3, 0.8, 0.5] }];
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${aiBase}/draw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, width, height, steps }),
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
  const fallback =
    (prevStep?.text && prevStep.text.trim()) ||
    "A mysterious drawing";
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

  async match() {
    const live = new Set(this.getConnections().map((c) => c.id));
    this.queue = this.queue.filter((entry) => live.has(entry.connId));
    if (this.queue.length === 0) return;
    const oldest = this.queue[0];
    const waited = Date.now() - (Number(oldest.since) || 0);
    if (this.queue.length < 2 && waited < SOLO_WAIT_MS) return;
    const group = this.queue.slice(0, GROUP_SIZE);
    this.queue = this.queue.slice(group.length);
    const code = registerRoom(freshCode());
    const conns = this.getConnections();
    for (const entry of group) {
      const conn = conns.find((c) => c.id === entry.connId);
      if (conn) {
        conn.send({ type: "matched", code, targetConnId: entry.connId });
      }
    }
  }
}

class LocalRelayRoom extends LocalActor {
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
    settings: {
      drawSeconds: 60,
      guessSeconds: 45,
      closingStep: false,
    },
  };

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
      name: cleanName(p.name) || (p.isBot ? "Bot" : ""),
      score: p.score ?? 0,
      isHost: Boolean(p.joined && !p.isBot && (p.connId || p.id) === this.state.hostConnId),
      isBot: Boolean(p.isBot || p.bot),
      bot: Boolean(p.isBot || p.bot),
      ready: Boolean(p.ready),
      done: Boolean(p.done),
    }));

    const hostSeatObj = seats.find((s) => s.connId === this.state.hostConnId) || null;
    const hostSeat = hostSeatObj ? hostSeatObj.seat : 0;

    // Never fall back to seats[0] for an unjoined guest; NameGate requires you === null.
    const you = seats.find((s) => s.connId === connId) || null;

    const settings = {
      drawSeconds: 60,
      guessSeconds: 45,
      closingStep: false,
      ...(this.state.settings || {}),
    };

    const assignments = {};
    if (this.state.phase === "turn" && Array.isArray(this.state.books) && this.state.books.length) {
      const isDrawTurn = this.state.mode === "animation" || (this.state.turn || 0) % 2 === 0;
      const n = seats.length;
      seats.forEach((s, pos) => {
        const bookIdx = getAssignedBook(
          pos,
          this.state.turn || 0,
          n,
          this.state.drawSchedule,
          this.state.guessSchedule
        );
        const book = this.state.books[bookIdx];
        const prevStep = book?.pages?.[book.pages.length - 1];
        assignments[s.connId] = isDrawTurn
          ? {
              kind: "draw",
              turn: this.state.turn || 0,
              prompt: prevStep?.text || extractBookPrompt(book) || "A mystery doodle",
              deadline: this.state.deadline,
            }
          : {
              kind: "guess",
              turn: this.state.turn || 0,
              drawing: prevStep?.strokes || [],
              strokes: prevStep?.strokes || [],
              ar: prevStep?.ar || 4 / 3,
              deadline: this.state.deadline,
            };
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
      reveal: {
        index: revealIndex,
        total: books.length,
        book: books[revealIndex] || null,
      },
    };
  }

  _broadcastPersonalized(lastMsg = null) {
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
        mode: saved.mode || "normal",
        players: saved.players || {},
        nextSeatNum: Number(saved.nextSeatNum) || 0,
        strokes: Array.isArray(saved.strokes) ? saved.strokes : [],
        messages: Array.isArray(saved.messages) ? saved.messages : [],
        settings: {
          drawSeconds: 60,
          guessSeconds: 45,
          closingStep: false,
          ...(saved.settings || {}),
        },
      };
    }
  }

  async handleConnect(conn) {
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
    const existing = this.state.players[conn.id];
    if (existing && !existing.isBot) {
      delete this.state.players[conn.id];
    }
    this._ensureHost();
    await this.storage.put("state", this.state);
    this._broadcastPersonalized();
  }

  async _maybeAdvancePhase() {
    const seated = this._getOrderedSeatedPlayers();
    if (!seated.length || !seated.every((p) => p.done)) return;

    if (this.state.phase === "prompts") {
      this.state.books = seated.map((p) => ({
        ownerSeat: p.seat,
        ownerName: cleanName(p.name) || "Player",
        pages: [
          {
            kind: "prompt",
            seat: p.seat,
            author: cleanName(p.name) || "Player",
            text: p.prompt || "A mystery doodle",
          },
        ],
      }));
      this.state.phase = "turn";
      this.state.turn = 0;
      this.state.deadline = Date.now() + (this.state.settings?.drawSeconds || 60) * 1000;
    } else if (this.state.phase === "turn") {
      const nextTurn = (this.state.turn || 0) + 1;
      const targetTurns = this.state.totalTurns || getTotalTurns(seated.length, this.state.settings?.closingStep);
      if (nextTurn >= targetTurns) {
        this.state.phase = "reveal";
        this.state.revealIndex = 0;
        return;
      }
      this.state.turn = nextTurn;
      const isDraw = this.state.mode === "animation" || nextTurn % 2 === 0;
      this.state.deadline =
        Date.now() +
        (isDraw ? this.state.settings?.drawSeconds || 60 : this.state.settings?.guessSeconds || 45) * 1000;
    } else {
      return;
    }

    const aiBase = process.env.AI_BASE_URL || "http://127.0.0.1:7865";
    const isDrawTurn = this.state.mode === "animation" || (this.state.turn || 0) % 2 === 0;
    const n = seated.length;

    for (let pos = 0; pos < n; pos++) {
      const p = seated[pos];
      if (p.isBot) {
        p.done = true;
        const bookIdx = getAssignedBook(
          pos,
          this.state.turn || 0,
          n,
          this.state.drawSchedule,
          this.state.guessSchedule
        );
        const book = this.state.books?.[bookIdx];
        if (book) {
          const prevStep = book.pages[book.pages.length - 1];
          if (isDrawTurn) {
            if (prevStep?.kind !== "draw") {
              const prompt = prevStep?.text || extractBookPrompt(book) || "a friendly doodle";
              const strokes = this.state.botAI
                ? await fetchBotDraw(aiBase, prompt, 232, 216, 4)
                : [{ c: 0, s: 1, p: [0.2, 0.5, 0.5, 0.3, 0.8, 0.5] }];
              book.pages.push({
                kind: "draw",
                seat: p.seat,
                author: cleanName(p.name) || "Bot",
                text: prompt,
                drawing: strokes,
                strokes,
                ar: 4 / 3,
              });
            }
          } else if (prevStep?.kind === "draw") {
            const guessText = await fetchBotGuess(aiBase, book, prevStep, this.state.botAI);
            book.pages.push({
              kind: "guess",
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

  async handleMessage(conn, msg) {
    if (!msg || typeof msg !== "object") return;
    const isHost = conn.id === this.state.hostConnId;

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
      if (!isHost) return;
      const seatedCount = this._getOrderedSeatedPlayers().length;
      if (seatedCount >= (this.state.maxPlayers || 12)) return;
      const botId = `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const botCount = Object.values(this.state.players).filter((p) => p.isBot).length + 1;
      this.state.players[botId] = {
        id: botId,
        connId: botId,
        seat: this._allocateSeatNum(),
        name: cleanName(msg.name) || `Bot ${botCount}`,
        joined: true,
        score: 0,
        isHost: false,
        isBot: true,
        bot: true,
        ready: true,
        done: false,
      };
    } else if (msg.type === "remove_bot") {
      if (!isHost) return;
      const targetKey = Object.keys(this.state.players).find(
        (k) => this.state.players[k]?.isBot && this.state.players[k]?.seat === msg.seat
      );
      if (targetKey) {
        delete this.state.players[targetKey];
      }
    } else if (msg.type === "mode") {
      if (!isHost) return;
      this.state.mode = msg.mode || "normal";
    } else if (msg.type === "settings") {
      if (!isHost) return;
      this.state.settings = {
        drawSeconds: msg.drawSeconds ?? this.state.settings.drawSeconds ?? 60,
        guessSeconds: msg.guessSeconds ?? this.state.settings.guessSeconds ?? 45,
        closingStep:
          msg.closingStep !== undefined
            ? Boolean(msg.closingStep)
            : Boolean(this.state.settings.closingStep),
      };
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
      this.state.deadline = Date.now() + 90_000;
      this.state.books = [];
      this.state.revealIndex = 0;
      const schedules = buildTurnSchedules(seated.length);
      this.state.drawSchedule = schedules.drawSchedule;
      this.state.guessSchedule = schedules.guessSchedule;
      this.state.totalTurns = getTotalTurns(seated.length, this.state.settings?.closingStep);
      const promptBase = process.env.AI_BASE_URL || "http://127.0.0.1:7865";
      let lastBotPrompt = "";
      for (const p of seated) {
        if (p.isBot) {
          p.done = true;
          if (!p.prompt) {
            p.prompt = await fetchBotPrompt(promptBase, lastBotPrompt);
            lastBotPrompt = p.prompt;
          }
        } else {
          p.done = false;
          p.prompt = "";
        }
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "prompt") {
      const player = this.state.players[conn.id];
      if (player?.joined) {
        player.done = true;
        player.prompt = maskProfanity(String(msg.text || "").trim()) || "A mystery doodle";
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "submit_drawing") {
      const seated = this._getOrderedSeatedPlayers();
      const pos = seated.findIndex((p) => p.connId === conn.id);
      const player = this.state.players[conn.id];
      if (pos >= 0 && player?.joined) {
        const bookIdx = getAssignedBook(
          pos,
          this.state.turn || 0,
          seated.length,
          this.state.drawSchedule,
          this.state.guessSchedule
        );
        const book = this.state.books?.[bookIdx];
        if (book) {
          const lastPage = book.pages[book.pages.length - 1];
          if (!lastPage || lastPage.kind !== "draw") {
            book.pages.push({
              kind: "draw",
              seat: player.seat,
              author: cleanName(player.name) || "Player",
              drawing: msg.strokes || [],
              strokes: msg.strokes || [],
              ar: msg.ar || 4 / 3,
            });
          }
        }
        player.done = true;
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "bot_draw") {
      if (!isHost) return;
      const seated = this._getOrderedSeatedPlayers();
      const pos = seated.findIndex((p) => p.isBot && p.seat === msg.seat);
      const botPlayer = pos >= 0 ? seated[pos] : null;
      if (botPlayer) {
        const bookIdx = getAssignedBook(
          pos,
          this.state.turn || 0,
          seated.length,
          this.state.drawSchedule,
          this.state.guessSchedule
        );
        const book = this.state.books?.[bookIdx];
        if (book) {
          const lastPage = book.pages[book.pages.length - 1];
          if (!lastPage || lastPage.kind !== "draw") {
            book.pages.push({
              kind: "draw",
              seat: botPlayer.seat,
              author: cleanName(botPlayer.name) || "Bot",
              drawing: msg.strokes || [],
              strokes: msg.strokes || [],
              ar: msg.ar || 4 / 3,
            });
          }
        }
        botPlayer.done = true;
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "submit_guess") {
      const seated = this._getOrderedSeatedPlayers();
      const pos = seated.findIndex((p) => p.connId === conn.id);
      const player = this.state.players[conn.id];
      if (pos >= 0 && player?.joined) {
        const bookIdx = getAssignedBook(
          pos,
          this.state.turn || 0,
          seated.length,
          this.state.drawSchedule,
          this.state.guessSchedule
        );
        const book = this.state.books?.[bookIdx];
        if (book) {
          const lastPage = book.pages[book.pages.length - 1];
          if (lastPage?.kind === "draw") {
            book.pages.push({
              kind: "guess",
              seat: player.seat,
              author: cleanName(player.name) || "Player",
              text: maskProfanity(String(msg.text || "").trim()) || "A doodle",
            });
          }
        }
        player.done = true;
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "reveal") {
      if (!isHost) return;
      this.state.revealIndex = Number(msg.index) || 0;
    } else if (msg.type === "next_reveal") {
      if (!isHost) return;
      const nextIdx = (this.state.revealIndex || 0) + 1;
      if (nextIdx >= (this.state.books || []).length) {
        this.state.phase = "lobby";
        this.state.status = "open";
        this.state.started = false;
        this.state.turn = 0;
        this.state.books = [];
        this.state.revealIndex = 0;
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
      host = new ActorHost(LocalRelayRoom, `relay-room:${key}`);
      relayRoomHosts.set(key, host);
    }
    return host;
  }

  return {
    Matchmaker: matchmakerHost,
    RelayRoom: getRelayRoomHost,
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
