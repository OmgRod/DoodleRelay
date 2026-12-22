// src/lib/relay/useBotDoodles.js
import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { planBotDoodle } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";

/**
 * The host's browser plans the doodles for bot players: the room asks for a
 * drawing, this asks the doodle planner for strokes, and sends them back.
 * Only a signed-in account with the AI permission may spend credits, and the
 * room is told up front so bots use their built-in drawings instead of waiting.
 */
export default function useBotDoodles(state, send) {
  const plan = useServerFn(planBotDoodle);
  const busy = useRef(new Set());
  const declared = useRef(false);
  const { user, isLoadingAuth } = useAuth();
  const isHost = !!state?.you?.isHost;
  const allowed = !!user && can(user, "bot_ai");

  useEffect(() => {
    if (!isHost || isLoadingAuth || declared.current) return;
    declared.current = true;
    send({ type: "bot_ai", enabled: allowed });
  }, [isHost, isLoadingAuth, allowed, send]);

  useEffect(() => {
    if (!allowed || !isHost || !state || state.phase !== "turn") return;
    for (const job of state.botJobs || []) {
      const key = `${job.turn}-${job.seat}`;
      if (busy.current.has(key)) continue;
      busy.current.add(key);
      plan({ data: { prompt: job.prompt || "a friendly doodle" } })
        .then((result) => {
          if (result && Array.isArray(result.strokes) && result.strokes.length) {
            send({
              type: "bot_draw",
              seat: job.seat,
              turn: job.turn,
              strokes: result.strokes,
              ar: result.ar,
            });
          }
        })
        .catch(() => busy.current.delete(key));
    }
  }, [state, send, plan, allowed, isHost]);
}
