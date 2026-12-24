// src/components/game/PromptPhase.jsx
import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import PromptArt from "./PromptArt";
import StageBar from "./StageBar";
import WaitingPanel from "./WaitingPanel";
import { promptBankForPack } from "@/lib/relay/prompts";
import { hasProfanity } from "@/lib/profanity";
import { useAuth } from "@/lib/AuthContext";
import { PROMPT_PACKS, isItemOwned, normalizeEquipped } from "@/lib/progression";

export default function PromptPhase({ state, assignment, send }) {
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const done = !!assignment?.done || submitted;
  const settings = state?.settings || {};
  const custom = Array.isArray(settings.customPrompts) ? settings.customPrompts : [];
  const { user } = useAuth();
  const equippedPack = normalizeEquipped(user).promptPack;
  const ownedPacks = Object.entries(PROMPT_PACKS).filter(([, pack]) =>
    isItemOwned(pack, user?.xp || 0, user?.ownedIds || [])
  );
  const [packKey, setPackKey] = useState(equippedPack);
  const pickedPack = useRef(false);
  const activePackKey = ownedPacks.some(([key]) => key === packKey) ? packKey : "default";
  const bank = custom.length ? custom : promptBankForPack(activePackKey);

  useEffect(() => {
    if (!pickedPack.current) setPackKey(equippedPack);
  }, [equippedPack]);
  const nextSuggestion = () => {
    for (let i = 0; i < 20; i++) {
      const pick = bank[Math.floor(Math.random() * bank.length)];
      if (pick && pick !== text) return pick;
    }
    return bank[0] || "A mystery doodle";
  };

  const submit = (event) => {
    event.preventDefault();
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    if (hasProfanity(clean)) {
      setError("Please keep it clean - remove offensive words.");
      return;
    }
    setError("");
    setSubmitted(true);
    send({ type: "prompt", text: clean });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <StageBar
        label="Step one"
        value="Write a prompt"
        deadline={assignment?.deadline}
        seconds={75}
        tone="grape"
      />

      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:gap-6">
        <PromptArt />

        <div className="flex min-h-0 flex-1 flex-col justify-center gap-2 overflow-y-auto">
          {done ? (
            <>
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 220, damping: 20 }}
                className="rounded-2xl border border-ink/10 bg-white px-5 py-6 text-center"
              >
                <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-ink/40">
                  Your prompt
                </p>
                <p className="mt-2 font-display text-xl font-semibold leading-tight text-ink sm:text-2xl">
                  “{assignment?.mine || text}”
                </p>
                <p className="mt-2 text-sm text-ink/45">Someone is about to try to draw that.</p>
              </motion.div>
              <WaitingPanel seats={state.seats} label="Prompt locked in" />
            </>
          ) : (
            <form onSubmit={submit} className="rounded-2xl border border-ink/10 bg-white p-4 sm:p-6">
              <p className="text-sm text-ink/55">
                Give someone something to draw. Short and silly beats clever - it has to survive
                being drawn badly.
              </p>
              <input
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  if (error) setError("");
                }}
                maxLength={80}
                placeholder="A penguin on a skateboard"
                aria-label="Your prompt"
                className="mt-3 w-full rounded-2xl border border-ink/15 bg-white px-4 py-3.5 font-display text-lg text-ink outline-none focus:border-ink/40"
              />
              {error && <p className="mt-2 text-xs font-medium text-berry">{error}</p>}
              {!custom.length && ownedPacks.length > 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink/40">
                    Prompt pack
                  </span>
                  {ownedPacks.map(([key, pack]) => {
                    const active = activePackKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          pickedPack.current = true;
                          setPackKey(key);
                        }}
                        className={`rounded-full px-2.5 py-1 text-[0.65rem] font-semibold transition ${
                          active ? "bg-ink text-paper" : "bg-ink/5 text-ink/60 hover:bg-ink/10"
                        }`}
                      >
                        {pack.name}
                      </button>
                    );
                  })}
                </div>
              )}
              {custom.length > 0 && (
                <p className="mt-2 text-[0.65rem] text-ink/45">
                  The host&apos;s custom prompt list is active.
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setText(nextSuggestion());
                    if (error) setError("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 px-3 py-2 text-xs font-semibold text-ink/70 transition hover:border-ink/40 hover:text-ink"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Surprise me
                </button>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={!text.trim()}
                  className="rounded-full bg-grape px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_30px_-14px_#A35BE0] transition hover:bg-grape/90 disabled:opacity-40"
                >
                  Lock it in
                </motion.button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
