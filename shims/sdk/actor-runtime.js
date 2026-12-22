// shims/sdk/actor-runtime.js
function createConnId() {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export class LocalActor {
  constructor({ id, storage, getConnections, broadcast }) {
    this.id = id;
    this.storage = storage;
    this._getConnections = getConnections;
    this._broadcast = broadcast;
  }

  getConnections() {
    return this._getConnections();
  }

  broadcast(msg) {
    this._broadcast(msg);
  }
}

function createMemoryStorage(namespace) {
  const map = new Map();
  return {
    async get(key) {
      return map.get(`${namespace}:${key}`);
    },
    async put(key, value) {
      map.set(`${namespace}:${key}`, structuredClone(value));
    },
    async delete(key) {
      map.delete(`${namespace}:${key}`);
    },
  };
}

export class ActorHost {
  constructor(ActorClass, namespace) {
    this.ActorClass = ActorClass;
    this.namespace = namespace;
    this.instances = new Map();
  }

  async getOrCreate(key = "default") {
    let entry = this.instances.get(key);
    if (entry) return entry;

    const sockets = new Map();
    const storage = createMemoryStorage(`${this.namespace}:${key}`);
    const actor = new this.ActorClass({
      id: key,
      storage,
      getConnections: () => Array.from(sockets.values()).map((s) => ({ id: s.id, send: (msg) => s._deliver(msg) })),
      broadcast: (msg) => {
        for (const socket of sockets.values()) {
          socket._deliver(msg);
        }
      },
    });

    entry = { actor, sockets };
    this.instances.set(key, entry);

    if (typeof actor.handleStart === "function") {
      await actor.handleStart();
    }
    return entry;
  }

  async connect(key = "default") {
    const entry = await this.getOrCreate(key);
    const connId = createConnId();
    const listeners = new Set();
    let closed = false;

    const socket = {
      id: connId,
      _deliver(msg) {
        if (closed) return;
        for (const fn of listeners) fn(msg);
      },
      subscribe(fn) {
        listeners.add(fn);
        return { unsubscribe: () => listeners.delete(fn) };
      },
      send(msg) {
        if (closed) return;
        if (typeof entry.actor.handleMessage === "function") {
          Promise.resolve(entry.actor.handleMessage({ id: connId }, msg)).catch((err) => {
            console.error(`[actor:${this.namespace}] handleMessage error:`, err);
          });
        }
      },
      close() {
        if (closed) return;
        closed = true;
        entry.sockets.delete(connId);
        if (typeof entry.actor.handleClose === "function") {
          Promise.resolve(entry.actor.handleClose({ id: connId })).catch((err) => {
            console.error(`[actor:${this.namespace}] handleClose error:`, err);
          });
        }
      },
    };

    entry.sockets.set(connId, socket);

    if (typeof entry.actor.handleConnect === "function") {
      await entry.actor.handleConnect({
        id: connId,
        send: (msg) => socket._deliver(msg),
      });
    }

    return socket;
  }
}

export function createActorClient(host) {
  const client = (key = "default") => {
    let activeSocket = null;
    const listeners = new Set();
    let unsub = null;
    let closed = false;

    const ensureConnected = async () => {
      if (closed) return null;
      if (!activeSocket) {
        try {
          activeSocket = await host.connect(key);
          if (closed) {
            activeSocket.close();
            activeSocket = null;
            return null;
          }
          unsub = activeSocket.subscribe((msg) => {
            for (const fn of listeners) fn(msg);
          });
        } catch (err) {
          console.error(`[actor:${key}] connect error:`, err);
          return null;
        }
      }
      return activeSocket;
    };

    const handle = {
      key,
      async connect() {
        await ensureConnected();
        return handle;
      },
      subscribe(fn) {
        listeners.add(fn);
        ensureConnected();
        return {
          unsubscribe() {
            listeners.delete(fn);
          },
        };
      },
      send(msg) {
        if (closed) return;
        ensureConnected().then((sock) => sock?.send(msg));
      },
      close() {
        closed = true;
        unsub?.unsubscribe();
        activeSocket?.close();
        activeSocket = null;
      },
    };

    return handle;
  };

  client.connect = async (key = "default") => {
    const handle = client(key);
    return handle.connect();
  };
  return client;
}
