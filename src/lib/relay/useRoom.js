// src/lib/relay/useRoom.js
import { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";

function generateUUID() {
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
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function connectionId() {
  try {
    const existing = sessionStorage.getItem("relayConnId");
    if (existing) return existing;
    const fresh = generateUUID();
    sessionStorage.setItem("relayConnId", fresh);
    return fresh;
  } catch {
    return generateUUID();
  }
}

function deviceId() {
  try {
    let id = localStorage.getItem("relayDeviceId");
    if (!id) {
      id = generateUUID();
      localStorage.setItem("relayDeviceId", id);
    }
    return id;
  } catch {
    return generateUUID();
  }
}

export default function useRoom(code) {
  const { user, isLoadingAuth } = useAuth();
  const [state, setState] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [status, setStatus] = useState("connecting");
  const [error, setError] = useState("");
  const [kickedMessage, setKickedMessage] = useState("");
  const roomRef = useRef(null);
  const joinedKeyRef = useRef("");
  const lastPhaseTurnRef = useRef("");

  useEffect(() => {
    if (!code) return;
    let alive = true;
    const devId = deviceId();
    const connId = connectionId();
    const room = base44.actors.RelayRoom(code);

    roomRef.current = { room, devId, connId };
    joinedKeyRef.current = "";
    lastPhaseTurnRef.current = "";
    setState(null);
    setAssignment(null);
    setError("");
    setKickedMessage("");
    setStatus("connecting");

    const sub = room.subscribe((msg) => {
      if (!alive || !msg) return;
      if (msg.type === "state") {
        const nextState = msg.state || null;
        const phaseTurnKey = nextState
          ? `${nextState.phase ?? ""}:${nextState.turn ?? 0}`
          : "";
        if (phaseTurnKey && phaseTurnKey !== lastPhaseTurnRef.current) {
          lastPhaseTurnRef.current = phaseTurnKey;
          setAssignment(msg.assignment ?? nextState?.assignment ?? null);
        } else if (msg.assignment !== undefined) {
          setAssignment(msg.assignment);
        }
        setState(nextState);
        setStatus("open");
      } else if (msg.type === "assignment") {
        setAssignment(msg.assignment ?? null);
      } else if (msg.type === "kicked") {
        alive = false;
        roomRef.current = null;
        setState(null);
        setAssignment(null);
        setKickedMessage(msg.message || "The host removed you from the room.");
        setStatus("kicked");
        room.close();
      } else if (msg.type === "error") {
        if (msg.code === "room_not_found") {
          alive = false;
          roomRef.current = null;
          setState(null);
          setStatus("not_found");
          room.close();
          return;
        }
        setError(msg.message || "Something went wrong.");
      }
    });

    const timeout = setTimeout(() => {
      if (alive) setStatus((prev) => (prev === "open" ? prev : "failed"));
    }, 12000);

    return () => {
      alive = false;
      clearTimeout(timeout);
      sub.unsubscribe();
      room.close();
      roomRef.current = null;
    };
  }, [code]);

  useEffect(() => {
    if (isLoadingAuth || !user || !roomRef.current) return;
    const key = `${code}:${user.id}`;
    if (joinedKeyRef.current === key) return;
    joinedKeyRef.current = key;

    const displayName = user.full_name || user.email?.split("@")[0] || "Player";
    roomRef.current.room.send({
      type: "join",
      deviceId: roomRef.current.devId,
      connectionId: roomRef.current.connId,
      name: displayName,
      userId: user.id,
      profileImage: user.profileImage || null,
      equippedTitle: user.equipped?.title || null,
      equippedFrame: user.equipped?.frame || "none",
    });
  }, [code, isLoadingAuth, user]);

  useEffect(() => {
    const id = setInterval(() => {
      const ref = roomRef.current;
      if (!ref?.room) return;
      ref.room.send({
        type: "sync",
        connectionId: ref.connId,
        deviceId: ref.devId,
      });
    }, 3000);
    return () => clearInterval(id);
  }, []);

  const send = useCallback(
    (msg) => {
      const ref = roomRef.current;
      if (!ref?.room || !msg) return;
      const payload =
        msg.type === "join"
          ? {
              ...msg,
              deviceId: ref.devId,
              connectionId: ref.connId,
              userId: user?.id ?? msg.userId ?? null,
            }
          : {
              ...msg,
              connectionId: msg.connectionId ?? ref.connId,
            };
      ref.room.send(payload);
    },
    [user?.id]
  );

  const clearError = useCallback(() => setError(""), []);

  return { state, assignment, status, error, kickedMessage, clearError, send };
}
