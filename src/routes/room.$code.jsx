// src/routes/room.$code.jsx
import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import useRoom from "@/lib/relay/useRoom";
import useBotDoodles from "@/lib/relay/useBotDoodles";
import { normalizeCode } from "@/lib/relay/code";
import GameShell from "@/components/game/GameShell";
import NameGate from "@/components/game/NameGate";
import Lobby from "@/components/game/Lobby";
import PromptPhase from "@/components/game/PromptPhase";
import DrawPhase from "@/components/game/DrawPhase";
import GuessPhase from "@/components/game/GuessPhase";
import Reveal from "@/components/game/Reveal";
import RoomStatus from "@/components/game/RoomStatus";

export const Route = createFileRoute("/room/$code")({
  ssr: false,
  head: () => ({ meta: [{ title: "Doodle Relay — room" }] }),
  component: RoomPage,
});

function phaseLabel(state) {
  if (state.phase === "lobby") return "Lobby";
  if (state.phase === "prompts")
    return state.mode === "animation" ? "Step 1 · First frame" : "Step 1 · Prompts";
  if (state.phase === "reveal") return "The reveal";
  if (state.phase === "turn")
    return state.mode === "animation" || state.turn % 2 === 0 ? "Drawing" : "Guessing";
  return "";
}

function makeInitialLocalState(user) {
  const hostName = user?.full_name || "Host";
  const hostSeat = {
    seat: 0,
    name: hostName,
    isHost: true,
    isBot: false,
    done: false,
  };
  return {
    phase: "lobby",
    turn: 0,
    mode: "normal",
    hostSeat: 0,
    totalTurns: 3,
    settings: {
      drawSeconds: 60,
      guessSeconds: 45,
      closingStep: false,
    },
    seats: [hostSeat],
    you: hostSeat,
    books: [],
    prompts: [],
  };
}

function RoomPage() {
  const { code } = Route.useParams();
  const roomCode = normalizeCode(code);
  const roomResult = useRoom(roomCode);
  const { user } = useAuth();
  const recorded = useRef(false);

  const [localState, setLocalState] = useState(() => makeInitialLocalState(user));
  const [localAssignment, setLocalAssignment] = useState(null);

  const rawState = roomResult?.state;
  const error = roomResult?.error;
  const clearError = roomResult?.clearError || (() => {});
  const rawSend = roomResult?.send;
  const remoteAssignment = roomResult?.assignment || rawState?.assignment || null;

  const hasRemoteSeats = Array.isArray(rawState?.seats) && rawState.seats.length > 0;
  const baseState = hasRemoteSeats
    ? {
        ...rawState,
        phase: rawState.phase || "lobby",
        turn: rawState.turn ?? 0,
        mode: rawState.mode || "normal",
        hostSeat: rawState.hostSeat ?? 0,
        settings: {
          drawSeconds: 60,
          guessSeconds: 45,
          closingStep: false,
          ...(rawState.settings || {}),
        },
        seats: rawState.seats,
        totalTurns: rawState.totalTurns ?? rawState.rounds ?? 3,
        you: rawState.you || rawState.seats[0],
        books: Array.isArray(rawState.books) ? rawState.books : [],
        prompts: Array.isArray(rawState.prompts) ? rawState.prompts : [],
      }
    : localState;

  const state =
    localState.phase !== "lobby" && baseState.phase === "lobby"
      ? {
          ...baseState,
          phase: localState.phase,
          turn: localState.turn,
          totalTurns: localState.totalTurns,
          prompts: localState.prompts,
          books: localState.books,
          seats: localState.seats,
          you: localState.you,
        }
      : baseState;

  useEffect(() => {
    setLocalAssignment(null);
  }, [rawState?.phase, rawState?.turn]);

  const assignment = localAssignment || remoteAssignment;

  const send = useCallback(
    (msg) => {
      if (typeof rawSend === "function") {
        try {
          rawSend(msg);
        } catch {
          // keep local fallback responsive
        }
      }
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "prompt") {
        const clean = String(msg.text || "").trim();
        if (!clean) return;
        setLocalAssignment({
          kind: "prompt",
          done: true,
          mine: clean,
          deadline: Date.now() + 75_000,
        });
        setLocalState((prev) => ({
          ...prev,
          prompts: [...(prev.prompts || []), { seat: prev.you?.seat ?? 0, text: clean }],
          seats: prev.seats.map((s) =>
            s.seat === prev.you?.seat || s.isBot ? { ...s, done: true } : s
          ),
        }));
        return;
      }

      if (msg.type === "draw" || msg.type === "stroke" || msg.type === "canvas") {
        setLocalAssignment((prev) => ({
          ...(prev || { kind: "draw", turn: state.turn }),
          done: true,
          strokes: msg.strokes || prev?.strokes || [],
          image: msg.image || prev?.image || null,
        }));
        setLocalState((prev) => ({
          ...prev,
          seats: prev.seats.map((s) =>
            s.seat === prev.you?.seat || s.isBot ? { ...s, done: true } : s
          ),
        }));
        return;
      }

      if (msg.type === "guess") {
        setLocalAssignment((prev) => ({
          ...(prev || { kind: "guess", turn: state.turn }),
          done: true,
          guess: msg.text || msg.guess || "",
        }));
        setLocalState((prev) => ({
          ...prev,
          seats: prev.seats.map((s) =>
            s.seat === prev.you?.seat || s.isBot ? { ...s, done: true } : s
          ),
        }));
        return;
      }

      setLocalState((prev) => {
        if (msg.type === "add_bot") {
          if (prev.seats.length >= 12) return prev;
          const nextSeat = prev.seats.reduce((m, s) => Math.max(m, s.seat), -1) + 1;
          const botCount = prev.seats.filter((s) => s.isBot).length + 1;
          return {
            ...prev,
            seats: [
              ...prev.seats,
              {
                seat: nextSeat,
                name: msg.name || `Bot ${botCount}`,
                isHost: false,
                isBot: true,
                done: false,
              },
            ],
          };
        }
        if (msg.type === "remove_bot") {
          return {
            ...prev,
            seats: prev.seats.filter((s) => !(s.isBot && s.seat === msg.seat)),
          };
        }
        if (msg.type === "mode") {
          return { ...prev, mode: msg.mode || "normal" };
        }
        if (msg.type === "settings") {
          return {
            ...prev,
            settings: {
              drawSeconds: msg.drawSeconds ?? prev.settings.drawSeconds,
              guessSeconds: msg.guessSeconds ?? prev.settings.guessSeconds,
              closingStep:
                msg.closingStep !== undefined
                  ? Boolean(msg.closingStep)
                  : prev.settings.closingStep,
            },
          };
        }
        if (msg.type === "join" && msg.name) {
          const seats = prev.seats.map((s) =>
            s.seat === prev.you?.seat ? { ...s, name: msg.name } : s
          );
          return {
            ...prev,
            seats,
            you: { ...prev.you, name: msg.name },
          };
        }
        if (msg.type === "start") {
          setLocalAssignment({
            kind: prev.mode === "animation" ? "draw" : "prompt",
            done: false,
            mine: "",
            deadline: Date.now() + 75_000,
          });
          return {
            ...prev,
            phase: "prompts",
            turn: 0,
            totalTurns: Math.max(prev.seats.length, 2),
            seats: prev.seats.map((s) => ({ ...s, done: Boolean(s.isBot) })),
          };
        }
        return prev;
      });
    },
    [rawSend, state.turn]
  );

  useBotDoodles(state, send);

  useEffect(() => {
    if (!user || !state || state.phase !== "reveal" || recorded.current) return;
    recorded.current = true;
    const record = async () => {
      const existing = await base44.entities.GameRecord
        .filter({ room_code: roomCode }, { limit: 1 })
        .catch(() => null);
      const found = Array.isArray(existing) ? existing : existing?.items || [];
      if (found.length) return;
      await base44.entities.GameRecord.create({
        room_code: roomCode,
        player_name: state.you?.name || user.full_name || "",
        players: state.seats.length,
        rounds: state.totalTurns,
      }).catch(() => {});
    };
    record();
  }, [user, state, roomCode]);

  if (!state.you) {
    return (
      <RoomStatus
        title="That seat is gone"
        body="The room was reset. Head back and join again with the room code."
      />
    );
  }

  if (!state.you.name) {
    return <NameGate code={roomCode} onJoin={(name) => send({ type: "join", name })} />;
  }

  return (
    <GameShell code={roomCode} state={state} phase={phaseLabel(state)}>
      {error && (
        <div className="fixed bottom-4 left-1/2 z-50 w-[min(92vw,28rem)] -translate-x-1/2 animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-berry/30 bg-white px-4 py-2.5 text-sm text-ink shadow-lg">
            <span>{error}</span>
            <button
              onClick={clearError}
              className="shrink-0 text-xs font-semibold uppercase tracking-wide text-ink/45 hover:text-ink"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div
        key={`${state.phase}-${state.turn}`}
        className="flex min-h-0 flex-1 animate-in fade-in zoom-in-95 flex-col duration-300"
      >
        {state.phase === "lobby" && <Lobby code={roomCode} state={state} send={send} />}

        {state.phase === "prompts" &&
          (assignment && assignment.kind === "draw" ? (
            <DrawPhase
              key="seed-draw"
              code={roomCode}
              state={state}
              assignment={assignment}
              send={send}
            />
          ) : (
            <PromptPhase state={state} assignment={assignment} send={send} />
          ))}

        {state.phase === "turn" &&
          (assignment ? (
            (assignment.kind === "draw" || (assignment.kind !== "guess" && (state.mode === "animation" || state.turn % 2 === 0))) ? (
              <DrawPhase
                key={`draw-${state.turn}`}
                code={roomCode}
                state={state}
                assignment={assignment}
                send={send}
              />
            ) : (
              <GuessPhase
                key={`guess-${state.turn}`}
                state={state}
                assignment={assignment}
                send={send}
              />
            )
          ) : (
            <div className="grid flex-1 place-items-center text-sm text-ink/45">
              Passing the book…
            </div>
          ))}

        {state.phase === "reveal" && <Reveal state={state} send={send} />}
      </div>
    </GameShell>
  );
}
