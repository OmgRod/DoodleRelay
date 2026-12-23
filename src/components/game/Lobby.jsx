// src/components/game/Lobby.jsx
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bot, Check, Crown, Plus, X, Info } from "lucide-react";
import { TONES } from "@/lib/relay/tones";
import UserAvatar from "@/components/account/UserAvatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const DRAW_TIMES = [60, 90, 120];
const MODES = [
  { id: "normal", label: "Normal" },
  { id: "score", label: "Score" },
  { id: "animation", label: "Animation" },
];

export default function Lobby({ code, state, send }) {
  const [activeInfo, setActiveInfo] = useState(null); // 'mode' | 'time' | 'closing' | null

  const settings = state?.settings || {
    drawSeconds: 60,
    guessSeconds: 45,
    closingStep: false,
    untimed: false,
  };
  const seats = Array.isArray(state?.seats) ? state.seats : [];
  const isHost = !!state?.you?.isHost;
  const host = seats.find((seat) => seat.seat === state?.hostSeat);
  const canStart = seats.length >= 2;

  return (
    <div className="grid h-full content-start gap-4 overflow-y-auto pb-2 lg:grid-cols-[1.35fr_1fr]">
      <section className="rounded-3xl border border-ink/10 bg-white p-6 card-lift">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink/40">
          Room code
        </p>
        <div className="mt-2 flex items-baseline gap-3 text-left">
          <span className="font-mono text-4xl font-semibold tracking-[0.08em] text-ink sm:text-5xl">
            {code}
          </span>
        </div>
        <p className="mt-2 text-sm text-ink/50">
          Share it however you like — everyone plays in the same room. The invite link is also in
          the top bar.
        </p>

        <div className="mt-6 space-y-1.5">
          {seats.map((seat, i) => (
            <div
              key={seat.seat}
              className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-ink/[0.03]"
            >
              <UserAvatar
                profileImage={seat.profileImage}
                name={seat.name}
                size={8}
                className={seat.profileImage ? "border border-ink/15 bg-white h-8 w-8" : `${TONES[i % TONES.length]} h-8 w-8`}
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                {seat.userId ? (
                  <Link
                    to="/u/$id"
                    params={{ id: seat.userId }}
                    className="hover:underline"
                  >
                    {seat.name || "Joining…"}
                  </Link>
                ) : (
                  seat.name || "Joining…"
                )}
                {seat.seat === state?.you?.seat && (
                  <span className="ml-2 rounded-full bg-ink/5 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-ink/45">
                    you
                  </span>
                )}
              </span>
              {seat.isBot && (
                <span className="inline-flex items-center gap-1 rounded-full bg-grape/10 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-grape">
                  <Bot className="h-3 w-3" /> bot
                </span>
              )}
              {seat.seat === state?.hostSeat && <Crown className="h-3.5 w-3.5 text-sunny" />}
              {isHost && seat.isBot && (
                <button
                  onClick={() => send({ type: "remove_bot", seat: seat.seat })}
                  aria-label={`Remove ${seat.name}`}
                  className="grid h-7 w-7 place-items-center rounded-full text-ink/30 transition hover:bg-ink/5 hover:text-berry"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {isHost ? (
          <div className="mt-6 space-y-4 border-t border-ink/10 pt-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => send({ type: "add_bot" })}
                disabled={seats.length >= 12}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 px-3 py-2 text-xs font-semibold text-ink transition hover:border-ink/40 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Add a bot
              </button>
              <span className="text-xs text-ink/40">
                Bots invent their own prompts and doodles.
              </span>
            </div>

            {/* Mode selection with Info button */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink/40">
                  Mode
                </span>
                <button
                  type="button"
                  onClick={() => setActiveInfo("mode")}
                  className="text-ink/40 hover:text-ink transition"
                  aria-label="Mode info"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {MODES.map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => send({ type: "mode", mode: mode.id })}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      state?.mode === mode.id
                        ? "bg-ink text-paper"
                        : "bg-ink/5 text-ink/60 hover:bg-ink/10"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Drawing time selection with Info button */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink/40">
                  Drawing time
                </span>
                <button
                  type="button"
                  onClick={() => setActiveInfo("time")}
                  className="text-ink/40 hover:text-ink transition"
                  aria-label="Drawing time info"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {DRAW_TIMES.map((seconds) => (
                  <button
                    key={seconds}
                    onClick={() =>
                      send({
                        type: "settings",
                        drawSeconds: seconds,
                        guessSeconds: settings.guessSeconds,
                        untimed: false,
                      })
                    }
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      !settings.untimed && settings.drawSeconds === seconds
                        ? "bg-ink text-paper"
                        : "bg-ink/5 text-ink/60 hover:bg-ink/10"
                    }`}
                  >
                    {seconds}s
                  </button>
                ))}
                <button
                  onClick={() =>
                    send({
                      type: "settings",
                      drawSeconds: settings.drawSeconds,
                      guessSeconds: settings.guessSeconds,
                      untimed: true,
                    })
                  }
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    settings.untimed
                      ? "bg-ink text-paper"
                      : "bg-ink/5 text-ink/60 hover:bg-ink/10"
                  }`}
                >
                  No timer
                </button>
              </div>
            </div>

            {/* Closing pass checkbox with Info button */}
            <div className="flex items-center gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-ink/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!settings.closingStep}
                  onChange={(event) =>
                    send({
                      type: "settings",
                      drawSeconds: settings.drawSeconds,
                      guessSeconds: settings.guessSeconds,
                      closingStep: event.target.checked,
                      untimed: !!settings.untimed,
                    })
                  }
                  className="h-3.5 w-3.5 accent-ink"
                />
                Extra closing pass
              </label>
              <button
                type="button"
                onClick={() => setActiveInfo("closing")}
                className="text-ink/40 hover:text-ink transition"
                aria-label="Extra closing pass info"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              onClick={() => send({ type: "start" })}
              disabled={!canStart}
              className="w-full rounded-full bg-berry py-3.5 text-sm font-semibold text-white transition hover:bg-berry/90 disabled:opacity-40"
            >
              {canStart ? "Let the doodle chaos begin" : "Add one more player or a bot"}
            </button>
          </div>
        ) : (
          <div className="mt-6 rounded-xl bg-ink/[0.03] px-4 py-3 text-sm text-ink/55">
            Waiting for <span className="font-semibold text-ink">{host?.name || "the host"}</span> to
            start the game…
          </div>
        )}
      </section>

      <aside className="space-y-4">
        <div className="rounded-3xl border border-ink/10 bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-ink">How it works</h2>
          <ol className="mt-4 space-y-4">
            {[
              "Everyone writes a prompt — or pinches one of ours.",
              "You draw the prompt you get, then the drawings get passed on.",
              "The next player guesses what it is, and someone draws that guess.",
              "Keep going until the books come home. Then we reveal the wreckage.",
            ].map((line, i) => (
              <li key={line} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sunny/25 text-xs font-bold text-ink">
                  {i + 1}
                </span>
                <span className="text-sm leading-relaxed text-ink/65">{line}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-3xl border border-ink/10 bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-ink">First time?</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/60">
            No drawing skills required — in fact, worse drawings make it funnier. Two players
            minimum, twelve maximum. One game takes about ten minutes.
          </p>
        </div>
      </aside>

      {/* Info Modals */}
      <Dialog open={activeInfo !== null} onOpenChange={(open) => !open && setActiveInfo(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {activeInfo === "mode" && "Game Modes Explained"}
              {activeInfo === "time" && "Drawing Time Explained"}
              {activeInfo === "closing" && "Extra Closing Pass Explained"}
            </DialogTitle>
            <DialogDescription className="pt-2 text-sm leading-relaxed text-ink/70">
              {activeInfo === "mode" && (
                <span className="space-y-2 block">
                  <strong className="block text-ink">Normal</strong>
                  Classic telephone game style where players alternate between drawing prompts and guessing previous drawings.
                  <span className="block mt-2 font-semibold text-ink">Score</span>
                  Competitive variant where points are awarded based on correct guesses and entertaining doodles.
                  <span className="block mt-2 font-semibold text-ink">Animation</span>
                  Focused mode designed to build smooth frame-by-frame sequential artwork across passing books.
                </span>
              )}
              {activeInfo === "time" && (
                <span>
                  Controls how many seconds (60s, 90s, or 120s) each player has to sketch their assigned prompt or drawing during the drawing phase. Choose longer times for detailed masterpieces or shorter times for frantic sketching! Pick No timer to turn all timers off for any mode.
                </span>
              )}
              {activeInfo === "closing" && (
                <span>
                  Adds a final guessing/closing pass at the very end of the round chain before the final book reveal. This ensures every book ends with a final hilarious guess statement summarizing the final drawing.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  );
}
