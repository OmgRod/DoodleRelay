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

  useEffect(() => {
    let alive = true;
    const devId = deviceId();
    const room = base44.actors.RelayRoom(code);
    roomRef.current = room;

    const sub = room.subscribe((msg) => {
      if (!alive || !msg) return;
      if (msg.type === "state") {
        setState(msg.state);
        if (msg.assignment) setAssignment(msg.assignment);
        setStatus("open");
      } else if (msg.type === "assignment") {
        setAssignment(msg.assignment);
      } else if (msg.type === "error") {
        setError(msg.message || "Something went wrong.");
      }
    });

    // Auto-join with display name when signed in; otherwise NameGate will prompt
    if (!isLoadingAuth && user) {
      const displayName = user.full_name || user.email?.split("@")[0] || "Player";
      room.send({ type: "join", deviceId: devId, name: displayName, userId: user.id });
    }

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
  }, [code, isLoadingAuth, user?.id]);

  useEffect(() => {
    const id = setInterval(() => {
      if (roomRef.current) roomRef.current.send({ type: "sync" });
    }, 3000);
    return () => clearInterval(id);
  }, []);

  const send = useCallback((msg) => {
    roomRef.current?.send(msg);
  }, []);

  const clearError = useCallback(() => setError(""), []);

  return { state, assignment, status, error, clearError, send };
}
