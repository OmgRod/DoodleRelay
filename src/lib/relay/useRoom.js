// src/lib/relay/useRoom.js
import { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";

function connectionId() {
  try {
    const existing = sessionStorage.getItem("relayConnId");
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    sessionStorage.setItem("relayConnId", fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

function deviceId() {
  try {
    let id = localStorage.getItem("relayDeviceId");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("relayDeviceId", id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export default function useRoom(code) {
  const { user, isLoadingAuth } = useAuth();
  const [state, setState] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [status, setStatus] = useState("connecting");
  const [error, setError] = useState("");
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
      } else if (msg.type === "error") {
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

  return { state, assignment, status, error, clearError, send };
}
