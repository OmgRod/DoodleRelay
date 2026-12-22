import { Actor } from 'base44:runtime/actors';

/* Quick Join queue: players wait here, and as soon as two are waiting (or one
 * has waited long enough) they are handed a fresh room code. Each client then
 * connects to that RelayRoom — whoever gets there first becomes its host. */

const SOLO_WAIT_MS = 12000;
const GROUP_SIZE = 8;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function freshCode() {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (let i = 0; i < 8; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export default class Matchmaker extends Actor {
  queue = [];

  async handleStart() {
    const saved = await this.storage.get('queue');
    if (Array.isArray(saved)) {
      this.queue = saved.filter((entry) => entry && typeof entry.connId === 'string');
    }
    const live = new Set(this.getConnections().map((c) => c.id));
    this.queue = this.queue.filter((entry) => live.has(entry.connId));
  }

  async handleConnect(conn) {
    conn.send({ type: 'waiting', count: this.queue.length });
  }

  async handleClose(conn) {
    const before = this.queue.length;
    this.queue = this.queue.filter((entry) => entry.connId !== conn.id);
    if (this.queue.length !== before) await this.persist();
    this.broadcast({ type: 'waiting', count: this.queue.length });
  }

  async handleMessage(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'join') {
      if (!this.queue.some((entry) => entry.connId === conn.id)) {
        this.queue.push({ connId: conn.id, since: Date.now() });
        await this.persist();
      }
    } else if (msg.type === 'leave') {
      this.queue = this.queue.filter((entry) => entry.connId !== conn.id);
      await this.persist();
    }
    await this.match();
    this.broadcast({ type: 'waiting', count: this.queue.length });
  }

  /** Bundles waiting players into a room and tells each of them its code. */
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
      if (conn) conn.send({ type: 'matched', code });
    }
    await this.persist();
  }

  persist() {
    return this.storage.put('queue', this.queue);
  }
}