import { useState } from "react";
import { motion } from "framer-motion";
import GameStage from "./GameStage";
import StageBar from "./StageBar";
import StrokeBoard from "./StrokeBoard";
import WaitingPanel from "./WaitingPanel";
import { hasProfanity } from "@/lib/profanity";

export default function GuessPhase({ state, assignment, send }) {
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const done = !!assignment?.done || submitted;

  const submit = (event) => {
    event.preventDefault();
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    if (hasProfanity(clean)) {
      setError("Please keep it clean — remove offensive words.");
      return;
    }
    setError("");
    setSubmitted(true);
    send({ type: "submit_guess", text: clean, turn: state.turn });
  };

  const board = (
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-ink/10 bg-[#FAFAFF]">
      <StrokeBoard strokes={assignment?.drawing || []} ar={assignment?.ar} />
    </div>
  );

  const side = done ? (
    <>
      <div className="rounded-2xl border border-ink/10 bg-white px-4 py-3 text-center">
        <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-ink/40">Your guess</p>
        <p className="mt-1 font-display text-lg font-semibold text-ink">“{assignment?.mine || text}”</p>
      </div>
      <WaitingPanel seats={state.seats} label="Guess sent" />
    </>
  ) : (
    <form onSubmit={submit} className="space-y-2">
      <div className="rounded-2xl border border-ink/10 bg-white p-2.5 sm:p-3">
        <p className="hidden text-[0.6rem] font-bold uppercase tracking-[0.16em] text-ink/40 sm:block">
          What on earth is this?
        </p>
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            if (error) setError("");
          }}
          maxLength={80}
          placeholder="It's obviously a…"
          aria-label="Your guess"
          className="w-full rounded-xl border border-ink/15 bg-white px-3 py-2.5 font-display text-base text-ink outline-none focus:border-ink/40 sm:mt-1.5"
        />
        {error && <p className="mt-1.5 text-xs font-medium text-berry">{error}</p>}
        <p className="mt-1.5 hidden text-xs text-ink/45 sm:block">
          Best guess wins — nonsense is allowed.
        </p>
      </div>
      <WaitingPanel seats={state.seats} label="Guess sent" />
      <motion.button
        type="submit"
        whileTap={{ scale: 0.97 }}
        disabled={!text.trim()}
        className="w-full rounded-2xl bg-ocean py-3.5 text-sm font-semibold text-white shadow-[0_10px_30px_-14px_#4298ED] transition hover:bg-ocean/90 disabled:opacity-40"
      >
        Send guess
      </motion.button>
    </form>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <StageBar
        label="Guess it"
        value="What on earth is this?"
        deadline={assignment?.deadline}
        seconds={state.settings.untimed ? 0 : state.settings.cursedTimer ? 15 : state.settings.guessSeconds}
        tone="ocean"
      />
      <GameStage board={board} side={side} />
    </div>
  );
}