import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { ArrowRight, Check, Copy, Crown, Download, PartyPopper, Send } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import RevealStep from "./RevealStep";
import { toneFor } from "@/lib/relay/tones";
import { useAuth } from "@/lib/AuthContext";
import { EMOJI_PACKS, emojiPackFor, isItemOwned, normalizeEquipped } from "@/lib/progression";
import { sfx } from "@/lib/relay/sfx";
import { copyChainImage, downloadChain } from "@/lib/relay/exportDoodle";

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
    ? { title: "Still recognisable!", body: "The chain survived - barely." }
    : { title: "A brand new species", body: "The original prompt is now a distant ancestor." };
}

function uniqueSeats(pages) {
  const seen = new Set();
  const out = [];
  for (const page of pages) {
    if (typeof page.seat !== "number" || seen.has(page.seat)) continue;
    seen.add(page.seat);
    out.push(page.seat);
  }
  return out;
}

export default function Reveal({ state, send }) {
  const reveal = state.reveal;
  const index = reveal ? reveal.index : -1;
  const { user } = useAuth();
  const [myVotes, setMyVotes] = useState({});
  const [spotVote, setSpotVote] = useState(null);

  const equipped = normalizeEquipped(user);
  const ownedEmojiPacks = Object.entries(EMOJI_PACKS).filter(([, pack]) =>
    isItemOwned(pack, user?.xp || 0, user?.ownedIds || [])
  );
  const [emojiPackKey, setEmojiPackKey] = useState(equipped.emoji);
  const pickedEmojiPack = useRef(false);
  const activeEmojiKey = ownedEmojiPacks.some(([key]) => key === emojiPackKey) ? emojiPackKey : "default";
  const emojiPack = emojiPackFor(activeEmojiKey);

  useEffect(() => {
    if (!pickedEmojiPack.current) setEmojiPackKey(equipped.emoji);
  }, [equipped.emoji]);

  useEffect(() => {
    if (index < 0) return;
    sfx.win();
    confetti({
      particleCount: 70,
      spread: 70,
      startVelocity: 34,
      origin: { y: 0.15 },
      colors: COLORS,
      scalar: 0.9,
    });
  }, [index]);

  useEffect(() => {
    setSpotVote(state.you?.spotVote || null);
  }, [state.you?.spotVote]);

  if (!reveal || !reveal.book) return null;

  const book = reveal.book;
  const isHost = !!state.you?.isHost;
  const isLast = reveal.index + 1 >= reveal.total;
  const verdict = verdictFor(book, state.mode);
  const nameOf = (seat) => state.seats.find((player) => player.seat === seat)?.name || "Someone";
  const toneOf = (seat) => toneFor(state.seats.findIndex((player) => player.seat === seat));
  const saboteur =
    state.saboteurSeat !== null && state.saboteurSeat !== undefined
      ? state.seats.find((seat) => seat.seat === state.saboteurSeat)
      : null;
  const drawSeats = uniqueSeats(book.pages.filter((page) => page.kind === "draw"));
  const guessSeats = uniqueSeats(book.pages.filter((page) => page.kind === "guess"));
  const reactions = state.reactions || [];
  const spotMode = state.mode === "spotbot";

  const castVote = (category, seat) => {
    setMyVotes((prev) => ({ ...prev, [category]: seat }));
    send({ type: "vote", category, targetSeat: seat });
  };

  const castSpotVote = (key) => {
    setSpotVote(key);
    const [bookIndex, pageIndex] = key.split(":").map(Number);
    send({ type: "spot_vote", bookIndex, pageIndex });
  };

  const react = (emoji) => send({ type: "reaction", emoji });

  const doDownload = () => {
    downloadChain(book, nameOf);
    toast.success("Chain image downloaded");
  };

  const doCopy = async () => {
    try {
      await copyChainImage(book, nameOf);
      toast.success("Chain image copied!");
    } catch (err) {
      toast.error(err.message || "Could not copy the image");
    }
  };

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
          {saboteur && (
            <span className="ml-1 rounded-full bg-berry/15 px-2.5 py-1 text-[0.65rem] font-semibold text-ink">
              Saboteur: {saboteur.name || "Someone"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={doCopy}
            className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-2.5 py-1.5 text-[0.65rem] font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
          >
            <Copy className="h-3 w-3" /> Copy Image
          </button>
          <button
            type="button"
            onClick={doDownload}
            className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-2.5 py-1.5 text-[0.65rem] font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
          >
            <Download className="h-3 w-3" /> Download PNG
          </button>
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

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink/10 bg-white/80 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink/40">React</span>
          {emojiPack.emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => react(emoji)}
              aria-label={`React with ${emoji}`}
              className="grid h-8 w-8 place-items-center rounded-full border border-ink/10 bg-white text-base transition hover:scale-110 hover:border-ink/35"
            >
              {emoji}
            </button>
          ))}
          {ownedEmojiPacks.length > 1 && (
            <label className="ml-1 inline-flex items-center gap-1">
              <span className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink/40">Pack</span>
              <select
                aria-label="Emoji pack"
                value={activeEmojiKey}
                onChange={(event) => {
                  pickedEmojiPack.current = true;
                  setEmojiPackKey(event.target.value);
                }}
                className="rounded-full border border-ink/15 bg-white px-2 py-1 text-[0.65rem] font-semibold text-ink/70 outline-none focus:border-ink/40"
              >
                {ownedEmojiPacks.map(([key, pack]) => (
                  <option key={key} value={key}>
                    {pack.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {spotMode && (
          <p className="text-[0.7rem] font-semibold text-berry">
            Spot the Bot: vote on the drawing you think a bot made!
          </p>
        )}
      </div>

      {reactions.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
          {reactions.map((r, i) => (
            <motion.span
              key={r.id || i}
              initial={{ opacity: 1, y: 0, scale: 0.9 }}
              animate={{ opacity: 0, y: -180, scale: 1.2 }}
              transition={{ duration: 2.4, ease: "easeOut" }}
              className="absolute bottom-24 text-3xl"
              style={{ left: `${15 + ((Number(r.seat) || 0) * 37 + (r.name?.length || 0) * 11) % 70}%` }}
            >
              {r.emoji}
            </motion.span>
          ))}
        </div>
      )}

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
              spotMode={spotMode}
              spotKey={page.kind === "draw" ? `${reveal.index}:${i}` : null}
              spotVotes={state.spotVotes || {}}
              mySpotVote={spotVote}
              onSpotVote={castSpotVote}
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

          {(drawSeats.length > 0 || guessSeats.length > 0) && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: book.pages.length * 0.12 + 0.15 }}
              className="ml-11 mt-2 rounded-2xl border border-ink/10 bg-white px-4 py-3 sm:ml-12"
            >
              <p className="flex items-center gap-1.5 text-[0.55rem] font-bold uppercase tracking-[0.18em] text-ink/40">
                <Crown className="h-3.5 w-3.5 text-sunny" /> Vote now - bonus XP &amp; Points
              </p>
              <div className="mt-2 space-y-2">
                {drawSeats.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-ink/55">Best Drawing</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {drawSeats.map((seat) => {
                        const voted = myVotes.drawing === seat;
                        return (
                          <button
                            key={seat}
                            type="button"
                            onClick={() => castVote("drawing", seat)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                              voted
                                ? "bg-berry text-white"
                                : "border border-ink/15 bg-white text-ink/65 hover:border-ink/35 hover:text-ink"
                            }`}
                          >
                            {voted && <Check className="h-3 w-3" />} {nameOf(seat)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {guessSeats.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-ink/55">Funniest Guess</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {guessSeats.map((seat) => {
                        const voted = myVotes.guess === seat;
                        return (
                          <button
                            key={seat}
                            type="button"
                            onClick={() => castVote("guess", seat)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                              voted
                                ? "bg-ocean text-white"
                                : "border border-ink/15 bg-white text-ink/65 hover:border-ink/35 hover:text-ink"
                            }`}
                          >
                            {voted && <Check className="h-3 w-3" />} {nameOf(seat)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              <p className="mt-2 flex items-center gap-1 text-[0.65rem] text-ink/45">
                <Send className="h-3 w-3" /> Votes give the winners extra XP, Points and a crown.
              </p>
            </motion.div>
          )}

          {state.mode === "score" && state.lastScores && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: book.pages.length * 0.12 + 0.2 }}
              className="ml-11 mt-2 rounded-2xl border border-ink/10 bg-white px-4 py-3 sm:ml-12"
            >
              <p className="text-[0.55rem] font-bold uppercase tracking-[0.18em] text-ink/40">
                Score points this game - added to your account Points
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
