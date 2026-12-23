// shims/sdk/actor-runtime.js
// Simple in-memory key/value storage shared across connections to one actor.
class MapStorage {
  constructor() {
    this._map = new Map();
  }
  async get(key) {
    return this._map.get(key);
  }
  async put(key, value) {
    this._map.set(key, value);
    return true;
  }
}

function createConnId() {
  const webCrypto = typeof crypto !== "undefined" ? crypto : globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    try {
      return webCrypto.randomUUID();
    } catch {
      // ignore
    }
  }
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    try {
      const bytes = new Uint8Array(16);
      webCrypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    } catch {
      // ignore
    }
  }
  return `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export class LocalActor {
  constructor({ id, getConnections, broadcast, storage, roomCode }) {
    this.id = id;
    this.roomCode = roomCode || null;
    this._getConnections = getConnections;
    this._broadcast = broadcast;
    this.storage = storage || new MapStorage();
  }

  getConnections() {
    return this._getConnections();
  }

  broadcast(msg) {
    this._broadcast(msg);
  }
}

export class ActorHost {
  constructor(ActorClass, namespace, options = {}) {
    this.ActorClass = ActorClass;
    this.namespace = namespace;
    this.options = options || {};
    this.instances = new Map();
  }

  async getOrCreate(instanceKey = "default") {
    let entry = this.instances.get(instanceKey);
    if (entry) return entry;

    const namespace = this.namespace;
    const sockets = new Map();
    const storage = new MapStorage();
    const actor = new this.ActorClass({
      id: instanceKey,
      roomCode: this.options?.roomCode || null,
      getConnections: () =>
        Array.from(sockets.values()).map((s) => ({
          id: s.id,
          send: (msg) => s._deliver(msg),
          close: () => s.close(),
        })),
      broadcast: (msg) => {
        for (const socket of sockets.values()) {
          socket._deliver(msg);
        }
      },
      storage,
    });

    // One actor instance serves every connection, so its message handlers run one
    // at a time: two players submitting at the same moment must not both advance
    // the phase or append the same bot page twice.
    let chain = Promise.resolve();
    const enqueue = (label, fn) => {
      chain = chain.then(fn).catch((err) => {
        console.error(`[actor:${namespace}] ${label} error:`, err);
      });
      return chain;
    };

    entry = { actor, sockets, enqueue };
    this.instances.set(instanceKey, entry);
    return entry;
  }

  /**
   * Opens a connection to the actor instance `instanceKey` (never a connection
   * id â€” the id is generated here). The handle returned carries `id`, `send`,
   * `subscribe` and `close`.
   */
  async connect(instanceKey = "default") {
    const entry = await this.getOrCreate(instanceKey);
    const namespace = this.namespace;
    const connId = createConnId();
    const listeners = new Set();
    // Messages sent before anyone subscribes (handleConnect's first snapshot)
    // are held here and flushed on the first subscribe().
    const mailbox = [];
    let subscribed = false;
    let closed = false;

    const connHandle = {
      id: connId,
      send: (msg) => socket._deliver(msg),
    };

    const socket = {
      id: connId,
      _deliver(msg) {
        if (closed) return;
        if (!subscribed) {
          if (mailbox.length < 64) mailbox.push(msg);
          return;
        }
        for (const fn of listeners) fn(msg);
      },
      subscribe(fn) {
        listeners.add(fn);
        if (!subscribed) {
          subscribed = true;
          const pending = mailbox.splice(0);
          for (const msg of pending) {
            if (closed) break;
            for (const listener of listeners) listener(msg);
          }
        }
        return { unsubscribe: () => listeners.delete(fn) };
      },
      send(msg) {
        if (closed) return;
        if (typeof entry.actor.handleMessage !== "function") return;
        entry.enqueue("handleMessage", () => entry.actor.handleMessage(connHandle, msg));
      },
      close() {
        if (closed) return;
        closed = true;
        entry.sockets.delete(connId);
        if (typeof entry.actor.handleClose === "function") {
          entry.enqueue("handleClose", () => entry.actor.handleClose(connHandle));
        }
      },
    };

    entry.sockets.set(connId, socket);

    if (typeof entry.actor.handleConnect === "function") {
      await entry.actor.handleConnect(connHandle);
    }

    return socket;
  }
}
