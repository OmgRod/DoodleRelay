// shims/sdk/actors.js
// Server-side actor classes (LocalMatchmaker, LocalRelayRoom) + client-side WebSocket actor handles.
// The WebSocket bridge is handled by src/server.js which imports the actor hosts here.

import { ActorHost, LocalActor } from "./actor-runtime.js";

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

function normalizeRoomCode(roomCode) {
  if (typeof roomCode === "string" && roomCode.trim()) return roomCode.trim().toUpperCase();
  if (roomCode && typeof roomCode === "object") {
    const raw = roomCode.roomCode || roomCode.code || roomCode.key || roomCode.id;
    if (typeof raw === "string" && raw.trim()) return raw.trim().toUpperCase();
  }
  return "DEFAULT";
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBotDraw(aiBase, prompt, width = 232, height = 216, steps = 4, retries = 5) {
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
      await sleep(1500 * (attempt + 1));
    }
  }
  return fallback;
}

async function fetchBotGuess(aiBase, book, prevStep) {
  const strokes = prevStep?.strokes || prevStep?.drawing || [];
  const originalPrompt = extractBookPrompt(book);
  const fallback =
    (prevStep?.text && prevStep.text.trim()) ||
    originalPrompt ||
    "Unrecognized drawing";
  try {
    const res = await fetch(`${aiBase}/guess`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        strokes,
        paths: [],
        width: 232,
        height: 216,
        hints: originalPrompt ? [originalPrompt] : [],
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
      return guess;
    }
  } catch (err) {
    console.warn("[ai] POST /guess error:", err);
  }
  return fallback;
}

// ── Server-side actor classes ──────────────────────────────────────────────────

class LocalMatchmaker extends LocalActor {
  queue = [];

  async handleStart() {
    const saved = await this.storage.get("queue");
    if (Array.isArray(saved)) {
      this.queue = saved.filter((entry) => entry && typeof entry.connId === "string");
    }
    const live = new Set(this.getConnections().map((c) => c.id));
    this.queue = this.queue.filter((entry) => live.has(entry.connId));
  }

  async handleConnect(conn) {
    conn.send({ type: "waiting", count: this.queue.length });
  }

  async handleClose(conn) {
    const before = this.queue.length;
    this.queue = this.queue.filter((entry) => entry.connId !== conn.id);
    if (this.queue.length !== before) await this.persist();
    this.broadcast({ type: "waiting", count: this.queue.length });
  }

  async _maybeAdvancePhase() {
    const players = Object.values(this.state.players || {});
    if (!players.length || !players.every((p) => p.done)) return;

    const snap = this.buildSnapshot(this.state.hostConnId);
    const seats = snap.seats || [];

    if (this.state.phase === "prompts") {
      this.state.books = seats.map((s) => ({
        ownerSeat: s.seat,
        ownerName: s.name,
        pages: [
          {
            kind: "prompt",
            seat: s.seat,
            author: s.name,
            text: this.state.players[s.connId]?.prompt || "A mystery doodle",
          },
        ],
      }));
      this.state.phase = "turn";
      this.state.turn = 0;
      this.state.deadline = Date.now() + (this.state.settings?.drawSeconds || 60) * 1000;
    } else if (this.state.phase === "turn") {
      const nextTurn = (this.state.turn || 0) + 1;
      if (nextTurn >= (this.state.totalTurns || seats.length || 2)) {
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
    for (const s of seats) {
      const p = this.state.players[s.connId];
      if (!p) continue;
      if (p.isBot) {
        p.done = true;
        const bookIdx = getBookIndexForSeat(s.seat, this.state.turn || 0, seats.length);
        const book = this.state.books?.[bookIdx];
        if (book) {
          const prevStep = book.pages[book.pages.length - 1];
          if (isDrawTurn) {
            if (prevStep?.kind !== "draw") {
              const prompt = prevStep?.text || extractBookPrompt(book) || "a friendly doodle";
              const strokes = await fetchBotDraw(aiBase, prompt, 232, 216, 4);
              book.pages.push({
                kind: "draw",
                seat: s.seat,
                author: s.name,
                text: prompt,
                drawing: strokes,
                strokes,
                ar: 4 / 3,
              });
            }
          } else if (prevStep?.kind === "draw") {
            const guessText = await fetchBotGuess(aiBase, book, prevStep);
            book.pages.push({ kind: "guess", seat: s.seat, author: s.name, text: guessText });
          }
        }
      } else {
        p.done = false;
      }
    }
  }

  async handleMessage(conn, msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "join") {
      if (!this.queue.some((entry) => entry.connId === conn.id)) {
        this.queue.push({ connId: conn.id, since: Date.now() });
        await this.persist();
      }
    } else if (msg.type === "leave") {
      this.queue = this.queue.filter((entry) => entry.connId !== conn.id);
      await this.persist();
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
    const code = freshCode();
    const conns = this.getConnections();
    for (const entry of group) {
      const conn = conns.find((c) => c.id === entry.connId);
      if (conn) {
        conn.send({ type: "matched", code, targetConnId: entry.connId });
      }
    }
    await this.persist();
  }

  persist() {
    return this.storage.put("queue", this.queue);
  }
}

class LocalRelayRoom extends LocalActor {
  state = {
    code: null,
    hostConnId: null,
    hostSeat: 0,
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

  buildSnapshot(connId) {
    const playersList = Object.values(this.state.players);
    const seats = playersList.map((p, idx) => ({
      seat: idx,
      index: idx,
      connId: p.connId || p.id,
      id: p.id || p.connId,
      name: p.name || "",
      score: p.score ?? 0,
      isHost: (p.connId || p.id) === this.state.hostConnId,
      isBot: Boolean(p.isBot || p.bot),
      bot: Boolean(p.isBot || p.bot),
      ready: Boolean(p.ready),
      done: Boolean(p.done),
    }));
    const hostSeatObj = seats.find((s) => s.connId === this.state.hostConnId) || seats[0];
    const hostSeat = hostSeatObj ? hostSeatObj.seat : 0;
    const you =
      seats.find((s) => s.connId === connId) ||
      seats[0] || {
        seat: 0,
        index: 0,
        connId: connId || "local",
        id: connId || "local",
        name: "Host",
        score: 0,
        isHost: true,
        isBot: false,
        bot: false,
        ready: false,
        done: false,
      };
    const settings = {
      drawSeconds: 60,
      guessSeconds: 45,
      closingStep: false,
      ...(this.state.settings || {}),
    };
    const assignments = {};
    if (this.state.phase === "turn" && Array.isArray(this.state.books) && this.state.books.length) {
      const isDrawTurn = this.state.mode === "animation" || (this.state.turn || 0) % 2 === 0;
      for (const s of seats) {
        const bookIdx = getBookIndexForSeat(s.seat, this.state.turn || 0, seats.length);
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
      }
    }
    const books = this.state.books || [];
    const revealIndex = Math.min(this.state.revealIndex || 0, Math.max(0, books.length - 1));
    return {
      ...this.state,
      code: this.state.code || this.id,
      hostSeat,
      settings,
      players: this.state.players,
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
        started: false,
        phase: saved.phase || "lobby",
        mode: saved.mode || "normal",
        players: saved.players || {},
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
    this.state.full = false;
    this.state.started = false;
    if (!this.state.status || this.state.status === "closed" || this.state.status === "not_found") {
      this.state.status = "open";
    }
    await this.storage.put("state", this.state);

    const snapshot = this.buildSnapshot(conn.id);
    const assignment = snapshot.assignments?.[conn.id] || { kind: "prompt", turn: 0 };

    conn.send({
      type: "state",
      ok: true,
      exists: true,
      status: "ok",
      connId: conn.id,
      hostConnId: this.state.hostConnId,
      state: snapshot,
      room: snapshot,
      players: snapshot.seats,
      assignment,
    });

    for (const c of this.getConnections()) {
      if (c.id === conn.id) continue;
      const snap = this.buildSnapshot(c.id);
      c.send({
        type: "players",
        ok: true,
        exists: true,
        status: "ok",
        targetConnId: c.id,
        hostConnId: this.state.hostConnId,
        state: snap,
        room: snap,
        players: snap.seats,
      });
    }
  }

  async handleClose(conn) {
    delete this.state.players[conn.id];
    if (this.state.hostConnId === conn.id) {
      const remaining = Object.keys(this.state.players).filter((k) => !this.state.players[k]?.isBot);
      this.state.hostConnId = remaining[0] || Object.keys(this.state.players)[0] || null;
      if (this.state.hostConnId && this.state.players[this.state.hostConnId]) {
        this.state.players[this.state.hostConnId].isHost = true;
      }
    }
    await this.storage.put("state", this.state);
    const snapshot = this.buildSnapshot(this.state.hostConnId);
    for (const c of this.getConnections()) {
      c.send({
        type: "state",
        ok: true,
        exists: true,
        status: "ok",
        hostConnId: this.state.hostConnId,
        state: snapshot,
        room: snapshot,
        players: snapshot.seats,
      });
    }
  }

  async _maybeAdvancePhase() {
    const players = Object.values(this.state.players || {});
    if (!players.length || !players.every((p) => p.done)) return;

    const snap = this.buildSnapshot(this.state.hostConnId);
    const seats = snap.seats || [];

    if (this.state.phase === "prompts") {
      this.state.books = seats.map((s) => ({
        ownerSeat: s.seat,
        ownerName: s.name,
        pages: [
          {
            kind: "prompt",
            seat: s.seat,
            author: s.name,
            text: this.state.players[s.connId]?.prompt || "A mystery doodle",
          },
        ],
      }));
      this.state.phase = "turn";
      this.state.turn = 0;
      this.state.deadline = Date.now() + (this.state.settings?.drawSeconds || 60) * 1000;
    } else if (this.state.phase === "turn") {
      const nextTurn = (this.state.turn || 0) + 1;
      if (nextTurn >= (this.state.totalTurns || seats.length || 2)) {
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
    for (const s of seats) {
      const p = this.state.players[s.connId];
      if (!p) continue;
      if (p.isBot) {
        p.done = true;
        const bookIdx = getBookIndexForSeat(s.seat, this.state.turn || 0, seats.length);
        const book = this.state.books?.[bookIdx];
        if (book) {
          const prevStep = book.pages[book.pages.length - 1];
          if (isDrawTurn) {
            if (prevStep?.kind !== "draw") {
              const prompt = prevStep?.text || extractBookPrompt(book) || "a friendly doodle";
              const strokes = await fetchBotDraw(aiBase, prompt, 232, 216, 4);
              book.pages.push({
                kind: "draw",
                seat: s.seat,
                author: s.name,
                text: prompt,
                drawing: strokes,
                strokes,
                ar: 4 / 3,
              });
            }
          } else if (prevStep?.kind === "draw") {
            const guessText = await fetchBotGuess(aiBase, book, prevStep);
            book.pages.push({ kind: "guess", seat: s.seat, author: s.name, text: guessText });
          }
        }
      } else {
        p.done = false;
      }
    }
  }

  async handleMessage(conn, msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "create" || msg.type === "init" || msg.type === "host") {
      this.state.code = normalizeRoomCode(msg.code || this.state.code || this.id);
      this.state.hostConnId = conn.id;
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
      this.state.players[conn.id] = {
        ...(this.state.players[conn.id] || {}),
        id: conn.id,
        connId: conn.id,
        name: msg.player?.name || msg.name || this.state.players[conn.id]?.name || "Host",
        score: 0,
        isHost: true,
        isBot: false,
        ready: true,
        done: false,
      };
    } else if (msg.type === "join") {
      if (!this.state.hostConnId || !this.state.players[this.state.hostConnId]) {
        this.state.hostConnId = conn.id;
      }
      const existing = this.state.players[conn.id] || {};
      this.state.players[conn.id] = {
        ...existing,
        ...(msg.player || {}),
        id: conn.id,
        connId: conn.id,
        userId: msg.userId || existing.userId || null,
        name: msg.player?.name ?? msg.name ?? existing.name ?? null,
        score: existing.score ?? 0,
        isHost: this.state.hostConnId === conn.id,
        isBot: false,
        done: existing.done ?? false,
      };
    } else if (msg.type === "identify") {
      const { deviceId, name } = msg || {};
      if (deviceId) {
        const oldKey = Object.keys(this.state.players).find(
          (k) => this.state.players[k]?.deviceId === deviceId && k !== conn.id
        );
        if (oldKey) {
          delete this.state.players[oldKey];
          const oldConn = this.getConnections().find((c) => c.id === oldKey);
          if (oldConn) {
            try { oldConn.close(); } catch { /* ignore */ }
          }
        }
      }
      this.state.players[conn.id] = {
        ...(this.state.players[conn.id] || {}),
        id: conn.id,
        connId: conn.id,
        deviceId: deviceId || null,
        name: name || this.state.players[conn.id]?.name || null,
        score: (this.state.players[conn.id] && this.state.players[conn.id].score) ?? 0,
        isHost: this.state.hostConnId === conn.id,
        isBot: false,
        ready: true,
        done: (this.state.players[conn.id] && this.state.players[conn.id].done) ?? false,
      };
    } else if (msg.type === "add_bot") {
      const botId = `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const botCount = Object.values(this.state.players).filter((p) => p.isBot).length + 1;
      this.state.players[botId] = {
        id: botId,
        connId: botId,
        name: msg.name || `Bot ${botCount}`,
        score: 0,
        isHost: false,
        isBot: true,
        bot: true,
        ready: true,
        done: false,
      };
    } else if (msg.type === "remove_bot") {
      const snap = this.buildSnapshot(conn.id);
      const target = snap.seats.find((s) => s.seat === msg.seat && s.isBot);
      if (target) {
        delete this.state.players[target.connId];
      }
    } else if (msg.type === "mode") {
      this.state.mode = msg.mode || "normal";
    } else if (msg.type === "settings") {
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
      this.state.phase = msg.phase || "prompts";
      this.state.status = "playing";
      this.state.started = true;
      this.state.turn = 0;
      this.state.deadline = Date.now() + 90_000;
      this.state.books = [];
      this.state.revealIndex = 0;
      const snap = this.buildSnapshot(conn.id);
      const seatCount = Math.max(1, snap.seats.length);
      this.state.totalTurns = Math.max(this.state.rounds || 3, seatCount * 2 - 1);
      for (const p of Object.values(this.state.players)) {
        if (p.isBot) {
          p.done = true;
          p.prompt = p.prompt || "A very tall sandwich";
        } else {
          p.done = false;
          p.prompt = "";
        }
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "prompt") {
      if (this.state.players[conn.id]) {
        this.state.players[conn.id].done = true;
        this.state.players[conn.id].prompt = String(msg.text || "").trim() || "A mystery doodle";
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "submit_drawing") {
      const snap = this.buildSnapshot(conn.id);
      const seat = snap.seats.find((s) => s.connId === conn.id)?.seat ?? 0;
      const bookIdx = getBookIndexForSeat(seat, this.state.turn || 0, snap.seats.length);
      const book = this.state.books?.[bookIdx];
      if (book) {
        const lastPage = book.pages[book.pages.length - 1];
        if (!lastPage || lastPage.kind !== "draw") {
          book.pages.push({
            kind: "draw",
            seat,
            author: this.state.players[conn.id]?.name || "Player",
            drawing: msg.strokes || [],
            strokes: msg.strokes || [],
            ar: msg.ar || 4 / 3,
          });
        }
      }
      if (this.state.players[conn.id]) this.state.players[conn.id].done = true;
      await this._maybeAdvancePhase();
    } else if (msg.type === "bot_draw") {
      const snap = this.buildSnapshot(conn.id);
      const botSeat = snap.seats.find((s) => s.seat === msg.seat && s.isBot);
      const bookIdx = getBookIndexForSeat(msg.seat, this.state.turn || 0, snap.seats.length);
      const book = this.state.books?.[bookIdx];
      if (book) {
        const lastPage = book.pages[book.pages.length - 1];
        if (!lastPage || lastPage.kind !== "draw") {
          book.pages.push({
            kind: "draw",
            seat: msg.seat,
            author: botSeat?.name || "Bot",
            drawing: msg.strokes || [],
            strokes: msg.strokes || [],
            ar: msg.ar || 4 / 3,
          });
        }
      }
      if (botSeat && this.state.players[botSeat.connId]) {
        this.state.players[botSeat.connId].done = true;
      }
      await this._maybeAdvancePhase();
    } else if (msg.type === "submit_guess") {
      const snap = this.buildSnapshot(conn.id);
      const seat = snap.seats.find((s) => s.connId === conn.id)?.seat ?? 0;
      const bookIdx = getBookIndexForSeat(seat, this.state.turn || 0, snap.seats.length);
      const book = this.state.books?.[bookIdx];
      if (book) {
        const lastPage = book.pages[book.pages.length - 1];
        if (lastPage?.kind === "draw") {
          book.pages.push({
            kind: "guess",
            seat,
            author: this.state.players[conn.id]?.name || "Player",
            text: String(msg.text || "").trim() || "A doodle",
          });
        }
      }
      if (this.state.players[conn.id]) this.state.players[conn.id].done = true;
      await this._maybeAdvancePhase();
    } else if (msg.type === "reveal") {
      this.state.revealIndex = Number(msg.index) || 0;
    } else if (msg.type === "next_reveal") {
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
    } else if (msg.type === "chat" || msg.type === "guess") {
      this.state.messages.push({ ...msg, connId: conn.id, ts: Date.now() });
    }
    await this.storage.put("state", this.state);

    for (const c of this.getConnections()) {
      const snap = this.buildSnapshot(c.id);
      const assignment = snap.assignments?.[c.id] || { kind: "prompt", turn: 0 };
      c.send({
        type: "state",
        ok: true,
        exists: true,
        status: "ok",
        connId: c.id,
        hostConnId: this.state.hostConnId,
        msg,
        state: snap,
        room: snap,
        players: snap.seats,
        assignment,
      });
    }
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
