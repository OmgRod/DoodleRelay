import { motion } from "framer-motion";
import StrokeBoard from "./StrokeBoard";
import { initialsOf } from "@/lib/relay/tones";

const ACTIONS = { prompt: "wrote the prompt", draw: "drew this", guess: "guessed" };

export default function RevealStep({
  page,
  index,
  total,
  name,
  tone,
  isOrigin,
  spotMode = false,
  spotKey = null,
  spotVotes = {},
  mySpotVote = null,
  onSpotVote = null,
}) {
  const last = index === total - 1;

  return (
    <div className="flex gap-2.5 sm:gap-3">
      <div className="flex w-8 shrink-0 flex-col items-center sm:w-9">
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: index * 0.12, type: "spring", stiffness: 260, damping: 18 }}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold text-white ring-2 ring-white sm:h-9 sm:w-9 ${tone}`}
        >
          {initialsOf(name)}
        </motion.span>
        {!last && (
          <motion.span
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: index * 0.12 + 0.18, duration: 0.4 }}
            className="my-1 w-0.5 flex-1 origin-top rounded-full bg-gradient-to-b from-ink/20 to-ink/5"
          />
        )}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: index * 0.12, type: "spring", stiffness: 180, damping: 22 }}
        className={`mb-2.5 min-w-0 flex-1 rounded-2xl border bg-white p-2.5 sm:mb-3 sm:p-3.5 ${
          isOrigin ? "border-berry/40 shadow-[0_16px_40px_-28px_#FF488A]" : "border-ink/10"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink/45">
            <span className="text-ink">{name}</span> {ACTIONS[page.kind] || "added"}
          </span>
          <span className="shrink-0 font-mono text-[0.6rem] font-semibold text-ink/25">
            {String(index + 1).padStart(2, "0")}
          </span>
        </div>

        {page.kind === "draw" ? (
          <>
            <div className="relative mt-2 h-40 overflow-hidden rounded-xl border border-ink/10 bg-[#FAFAFF] sm:h-56">
              <StrokeBoard strokes={page.drawing} ar={page.ar} />
            </div>
            {spotMode && spotKey && onSpotVote && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSpotVote(spotKey)}
                  className={`rounded-full px-3 py-1 text-[0.65rem] font-semibold transition ${
                    mySpotVote === spotKey
                      ? "bg-berry text-white"
                      : "border border-ink/15 bg-white text-ink/60 hover:border-ink/35 hover:text-ink"
                  }`}
                >
                  {mySpotVote === spotKey ? "Your bot vote" : "Vote: this is a bot"}
                </button>
                {spotVotes?.[spotKey] > 0 && (
                  <span className="text-[0.65rem] font-semibold text-ink/45">
                    {spotVotes[spotKey]} bot vote{spotVotes[spotKey] === 1 ? "" : "s"}
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="mt-1.5 font-display text-base font-semibold leading-snug text-ink sm:text-lg">
            “{page.text || "-"}”
          </p>
        )}
      </motion.div>
    </div>
  );
}