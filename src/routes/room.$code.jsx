// src/routes/room.$code.jsx
import { useEffect, useRef } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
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
  head: () => ({ meta: [{ title: "Room — Doodle Relay" }] }),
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

function hasValidSeat(you) {
  return Boolean(
    you &&
      you.seat !== undefined &&
      you.seat !== null &&
      String(you.name || "").trim().length > 0
  );
}

function RoomPage() {
  const { code } = Route.useParams();
  const roomCode = normalizeCode(code);
  const { state, assignment, status, error, kickedMessage, clearError, send } = useRoom(roomCode);
  const { user, isLoadingAuth } = useAuth();
  const navigate = useNavigate();
  const recorded = useRef(false);

  useEffect(() => {
    if (status === "not_found") {
      toast.error("That room does not exist. You were sent home.");
      navigate({ to: "/", replace: true });
    }
    if (status === "kicked") {
      toast.error(kickedMessage || "The host removed you from the room.");
      navigate({ to: "/", replace: true });
    }
  }, [status, kickedMessage, navigate]);

  const normalizedState = state
    ? {
        ...state,
        phase: state.phase || "lobby",
        turn: state.turn ?? 0,
        mode: state.mode || "normal",
        hostSeat: state.hostSeat ?? 0,
        settings: {
          drawSeconds: 60,
          guessSeconds: 45,
          closingStep: false,
          untimed: false,
          ...(state.settings || {}),
        },
        seats: Array.isArray(state.seats) ? state.seats : [],
        totalTurns: state.totalTurns ?? state.rounds ?? 3,
        books: Array.isArray(state.books) ? state.books : [],
        prompts: Array.isArray(state.prompts) ? state.prompts : [],
      }
    : null;

  const activeAssignment = assignment ?? normalizedState?.assignment ?? null;

  const isHost =
    Boolean(normalizedState?.you) &&
    normalizedState.you.seat !== undefined &&
    normalizedState.you.seat !== null &&
    normalizedState.you.seat === normalizedState.hostSeat;

  useBotDoodles(isHost ? normalizedState : null, send);

  useEffect(() => {
    if (!user || !normalizedState || normalizedState.phase !== "reveal" || recorded.current) {
      return;
    }
    if (!isHost) return;
    recorded.current = true;
    const record = async () => {
      const existing = await base44.entities.GameRecord
        .filter({ room_code: roomCode }, { limit: 1 })
        .catch(() => null);
      const found = Array.isArray(existing) ? existing : existing?.items || [];
      if (found.length) return;
      await base44.entities.GameRecord.create({
        room_code: roomCode,
        player_name: normalizedState.you?.name || user.full_name || "",
        players: normalizedState.seats.length,
        rounds: normalizedState.totalTurns,
      }).catch(() => {});
    };
    record();
  }, [user, normalizedState, roomCode, isHost]);

  if (!normalizedState) {
    if (status === "kicked") {
      return (
        <RoomStatus
          title="Removed from the room"
          body="The host removed you. Taking you home…"
        />
      );
    }
    if (status === "not_found") {
      return (
        <RoomStatus
          title="Room not found"
          body="That room does not exist. Taking you home…"
        />
      );
    }
    if (status === "failed") {
      return (
        <RoomStatus
          title="Couldn't reach the room"
          body="Connection timed out. Check the room code and try again."
        />
      );
    }
    return (
      <RoomStatus
        title={isLoadingAuth ? "Checking session…" : "Joining room…"}
        body="Syncing seats and game state with the server."
      />
    );
  }

  if (!hasValidSeat(normalizedState.you)) {
    return (
      <NameGate
        code={roomCode}
        onJoin={(name) => send({ type: "join", name })}
      />
    );
  }

  return (
    <GameShell code={roomCode} state={normalizedState} send={send} phase={phaseLabel(normalizedState)}>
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
        key={`${normalizedState.phase}-${normalizedState.turn}`}
        className="flex min-h-0 flex-1 animate-in fade-in zoom-in-95 flex-col duration-300"
      >
        {normalizedState.phase === "lobby" && (
          <Lobby code={roomCode} state={normalizedState} send={send} />
        )}

        {normalizedState.phase === "prompts" &&
          (activeAssignment && activeAssignment.kind === "draw" ? (
            <DrawPhase
              key="seed-draw"
              code={roomCode}
              state={normalizedState}
              assignment={activeAssignment}
              send={send}
            />
          ) : (
            <PromptPhase
              state={normalizedState}
              assignment={activeAssignment}
              send={send}
            />
          ))}

        {normalizedState.phase === "turn" &&
          (activeAssignment ? (
            activeAssignment.kind === "draw" ||
            (activeAssignment.kind !== "guess" &&
              (normalizedState.mode === "animation" || normalizedState.turn % 2 === 0)) ? (
              <DrawPhase
                key={`draw-${normalizedState.turn}`}
                code={roomCode}
                state={normalizedState}
                assignment={activeAssignment}
                send={send}
              />
            ) : (
              <GuessPhase
                key={`guess-${normalizedState.turn}`}
                state={normalizedState}
                assignment={activeAssignment}
                send={send}
              />
            )
          ) : (
            <div className="grid flex-1 place-items-center text-sm text-ink/45">
              Passing the book…
            </div>
          ))}

        {normalizedState.phase === "reveal" && (
          <Reveal state={normalizedState} send={send} />
        )}
      </div>
    </GameShell>
  );
}
