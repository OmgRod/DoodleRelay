import { useEffect } from "react";
import confetti from "canvas-confetti";
import { ArrowRight, PartyPopper } from "lucide-react";
import { motion } from "framer-motion";
import RevealStep from "./RevealStep";
import { toneFor } from "@/lib/relay/tones";

const COLORS = ["#FF488A", "#FFCE48", "#A35BE0", "#2ED598", "#4298ED"];

function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2);
}

function verdictFor(book, mode) {
  const first = book.pages.find((page) => page.kind === "prompt");
  const guesses = book.pages.filter((page) => page.kind === "guess");
  const last = guesses[guesses.length - 1];
  if (mode === "animation" && !last) {
    return {
      title: "The loop closes",
      body: `${book.pages.length} frames of suspicious motion.`,
    };
  }
  if (!last) return { title: "Nobody got that far", body: "The book stopped early. Bold." };
  const origin = new Set(words(first && first.text));
  const kept = words(last.text).some((word) => origin.has(word));
  return kept
    ? { title: "Still recognisable!", body: "The chain survived — barely." }
    : { title: "A brand new species", body: "The original prompt is now a distant ancestor." };
}

export default function Reveal({ state, send }) {
  const reveal = state.reveal;
  const index = reveal ? reveal.index : -1;

  useEffect(() => {
    if (index < 0) return;
    confetti({
      particleCount: 70,
      spread: 70,
      startVelocity: 34,
      origin: { y: 0.15 },
      colors: COLORS,
      scalar: 0.9,
    });
  }, [index]);

  if (!reveal || !reveal.book) return null;

  const book = reveal.book;
  const isHost = !!state.you?.isHost;
  const isLast = reveal.index + 1 >= reveal.total;
  const verdict = verdictFor(book, state.mode);
  const nameOf = (seat) => state.seats.find((player) => player.seat === seat)?.name || "Someone";
  const toneOf = (seat) => toneFor(state.seats.findIndex((player) => player.seat === seat));

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink/10 bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          <motion.span
            animate={{ rotate: [0, -12, 12, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
            className="grid h-7 w-7 place-items-center rounded-full bg-berry/10"
          >
            <PartyPopper className="h-3.5 w-3.5 text-berry" />
          </motion.span>
          <div>
            <p className="text-[0.55rem] font-bold uppercase tracking-[0.18em] text-ink/40">
              The reveal
            </p>
            <p className="font-display text-sm font-semibold leading-tight text-ink sm:text-base">
              Book {reveal.index + 1} <span className="text-ink/30">of {reveal.total}</span>
            </p>
          </div>
        </div>

        {reveal.total > 1 && (
          <div className="flex items-center gap-1.5">
            {Array.from({ length: reveal.total }, (_, i) => (
              <button
                key={i}
                disabled={!isHost}
                onClick={() => send({ type: "reveal", index: i })}
                aria-label={`Show book ${i + 1}`}
                className={`h-2.5 rounded-full transition-all ${
                  i === reveal.index ? "w-6 bg-berry" : "w-2.5 bg-ink/15"
                } ${isHost ? "hover:bg-ink/40" : ""}`}
              />
            ))}
          </div>
        )}

        {isHost ? (
          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={() => send({ type: "next_reveal" })}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90 sm:text-sm"
          >
            {isLast ? "Back to the lobby" : "Next book"}
            <ArrowRight className="h-3.5 w-3.5" />
          </motion.button>
        ) : (
          <p className="text-xs text-ink/45">Waiting for the host…</p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl pb-4">
          {book.pages.map((page, i) => (
            <RevealStep
              key={`${reveal.index}-${i}`}
              page={page}
              index={i}
              total={book.pages.length}
              name={nameOf(page.seat)}
              tone={toneOf(page.seat)}
              isOrigin={i === 0}
            />
          ))}

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: book.pages.length * 0.12 + 0.1 }}
            className="ml-11 rounded-2xl border border-sunny/60 bg-sunny/10 px-4 py-3 sm:ml-12"
          >
            <p className="font-display text-base font-semibold text-ink">{verdict.title}</p>
            <p className="text-sm text-ink/55">{verdict.body}</p>
          </motion.div>

          {state.mode === "score" && state.lastScores && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: book.pages.length * 0.12 + 0.2 }}
              className="ml-11 mt-2 rounded-2xl border border-ink/10 bg-white px-4 py-3 sm:ml-12"
            >
              <p className="text-[0.55rem] font-bold uppercase tracking-[0.18em] text-ink/40">
                Points this game
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {state.lastScores.deltas.map((row) => (
                  <span
                    key={row.seat}
                    className="inline-flex items-center gap-1.5 rounded-full bg-ink/5 px-2.5 py-1 text-xs font-semibold text-ink"
                  >
                    {nameOf(row.seat)}
                    <span className={row.points ? "text-minty" : "text-ink/35"}>
                      +{row.points}
                    </span>
                    <span className="text-ink/35">{row.total}</span>
                  </span>
                ))}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}