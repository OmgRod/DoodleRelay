// src/lib/relay/useQuickJoin.js
import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";

/** Waits in the matchmaking queue until the room hands back a room code. */
export default function useQuickJoin(onMatched) {
  const [waiting, setWaiting] = useState(0);
  const matched = useRef(onMatched);
  matched.current = onMatched;

  useEffect(() => {
    let alive = true;
    let joined = false;
    const room = base44.actors.Matchmaker("quickjoin");

    const sub = room.subscribe((msg) => {
      if (!alive || !msg) return;
      if (!joined) {
        joined = true;
        room.send({ type: "join" });
      }
      if (msg.type === "waiting") setWaiting(Number(msg.count) || 0);
      else if (msg.type === "matched" && msg.code) matched.current(msg.code);
    });

    const sync = setInterval(() => room.send({ type: "sync" }), 3000);

    return () => {
      alive = false;
      clearInterval(sync);
      sub.unsubscribe();
      room.close();
    };
  }, []);

  return { waiting };
}
