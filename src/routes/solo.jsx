import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Flame, LogIn, RefreshCw, Send, Star, Trophy } from "lucide-react";
import { toast } from "sonner";
import TopNav from "@/components/TopNav";
import StrokeBoard from "@/components/game/StrokeBoard";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REWARD_RATES, levelProgress } from "@/lib/progression";

export const Route = createFileRoute("/solo")({
  ssr: false,
  head: () => ({ meta: [{ title: "Solo Endless — Doodle Relay" }] }),
  component: SoloPage,
});

function noProfanity(text) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function wordsOf(text) {
  return noProfanity(text)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2);
}

function isCorrectGuess(guess, prompt) {
  const norm = (value) => noProfanity(value).toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (!guess || !prompt) return false;
  if (norm(guess) === norm(prompt)) return true;
  const promptWords = wordsOf(prompt);
  const guessWords = wordsOf(guess);
  if (!promptWords.length || !guessWords.length) return false;
  const hits = guessWords.filter((word) => promptWords.includes(word));
  if (!hits.length) return false;
  const needed = Math.max(1, Math.ceil(promptWords.length / 2));
  return hits.length >= needed || hits.length >= 2;
}

function authHeaders() {
  const token =
    typeof window !== "undefined"
      ? window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token")
      : null;
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function readGuest() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem("doodlerelay_guest_progress") || "{}");
    return { xp: Number(parsed.xp) || 0, points: Number(parsed.points) || 0, lastDaily: parsed.lastDaily || null };
  } catch {
    return { xp: 0, points: 0, lastDaily: null };
  }
}

function writeGuest(next) {
  try {
    window.localStorage.setItem("doodlerelay_guest_progress", JSON.stringify(next));
  } catch { /* ignore */ }
}

function SoloPage() {
  const { user, refresh, navigateToLogin } = useAuth();
  const [doodle, setDoodle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [guess, setGuess] = useState("");
  const [result, setResult] = useState(null);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const [busy, setBusy] = useState(false);

  const loadDoodle = useCallback(async (exclude = "") => {
    setLoading(true);
    setResult(null);
    setGuess("");
    try {
      const res = await fetch(`/api/base44/auth/solo-doodle?style=any&exclude=${encodeURIComponent(exclude)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.prompt) throw new Error(data.error || "Could not load a doodle");
      setDoodle(data);
    } catch (err) {
      toast.error(err.message || "Could not load a doodle");
      setDoodle(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDoodle("");
    try {
      const saved = Number(window.localStorage.getItem("doodlerelay_solo_best")) || 0;
      setBest(saved);
    } catch { /* ignore */ }
  }, [loadDoodle]);

  const submit = async (event) => {
    event.preventDefault();
    if (!doodle || result || busy) return;
    const clean = noProfanity(guess);
    if (!clean) return;
    const ok = isCorrectGuess(clean, doodle.prompt);
    const nextStreak = ok ? streak + 1 : 0;
    setStreak(nextStreak);
    if (ok && nextStreak > best) {
      setBest(nextStreak);
      try {
        window.localStorage.setItem("doodlerelay_solo_best", String(nextStreak));
      } catch { /* ignore */ }
    }
    setResult({ ok, answer: doodle.prompt, guess: clean });

    if (ok) {
      if (user) {
        setBusy(true);
        try {
          const res = await fetch("/api/base44/auth/solo-reward", {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({ correct: true, streak: nextStreak }),
          });
          if (res.ok) await refresh();
        } catch { /* ignore */ }
        setBusy(false);
      } else {
        const bonusSteps = Math.min(10, nextStreak - 1);
        const xpGain = REWARD_RATES.solo_correct.xp + REWARD_RATES.solo_streak.xp * bonusSteps;
        const pointsGain = REWARD_RATES.solo_correct.points + REWARD_RATES.solo_streak.points * bonusSteps;
        const prev = readGuest();
        writeGuest({ ...prev, xp: prev.xp + xpGain, points: prev.points + pointsGain });
      }
    }
  };

  const skip = () => {
    if (!doodle || result) return;
    setStreak(0);
    setResult({ ok: false, answer: doodle.prompt, guess: "", skipped: true });
  };

  const progress = levelProgress(user?.xp || 0);

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold text-ink">Solo Endless</h1>
            <p className="mt-1 text-sm text-ink/55">
              Guess the bot&apos;s doodle to keep your streak alive. Built from the pre-generated doodle cache.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-berry/30 bg-berry/10 px-3 py-1.5 text-sm font-bold text-ink">
              <Flame className="h-4 w-4 text-berry" /> Streak {streak}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sunny/50 bg-sunny/15 px-3 py-1.5 text-sm font-bold text-ink">
              <Trophy className="h-4 w-4" /> Best {best}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-ink/10 bg-white p-3 text-xs text-ink/60">
          {user ? (
            <span>
              Level {progress.level} · {user.xp || 0} XP · {user.points || 0} Points. Correct guesses earn +10 XP
              / +5 Points plus a streak bonus (up to ×10).
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              <LogIn className="h-3.5 w-3.5" />
              Guests can play free. Sign in to save your streak rewards.
              <Button type="button" size="sm" variant="outline" className="h-7 rounded-full text-xs" onClick={navigateToLogin}>
                Sign in
              </Button>
            </span>
          )}
        </div>

        <div className="mt-5 rounded-3xl border border-ink/10 bg-white p-5">
          {loading ? (
            <p className="py-16 text-center text-sm text-ink/50">Loading a doodle…</p>
          ) : !doodle ? (
            <div className="py-10 text-center">
              <p className="text-sm text-ink/60">Solo mode is unavailable right now.</p>
              <Button type="button" size="sm" variant="outline" className="mt-3 rounded-full" onClick={() => loadDoodle("")}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Try again
              </Button>
            </div>
          ) : (
            <>
              <div
                className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-ink/10"
                style={{ backgroundColor: "#ffffff" }}
              >
                <StrokeBoard strokes={doodle.strokes || []} ar={doodle.ar || 4 / 3} />
              </div>

              {!result ? (
                <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={guess}
                    onChange={(event) => setGuess(event.target.value)}
                    maxLength={80}
                    placeholder="What is this doodle?"
                    aria-label="Your guess"
                    className="flex-1"
                  />
                  <Button type="submit" disabled={!guess.trim() || busy} className="rounded-full">
                    <Send className="mr-1.5 h-3.5 w-3.5" /> {busy ? "Scoring…" : "Guess"}
                  </Button>
                  <Button type="button" variant="outline" onClick={skip} className="rounded-full">
                    Give up
                  </Button>
                </form>
              ) : (
                <div className="mt-4 space-y-3">
                  <div
                    className={`rounded-2xl border p-4 ${
                      result.ok ? "border-minty/50 bg-minty/15" : "border-berry/40 bg-berry/10"
                    }`}
                  >
                    <p className="font-display text-lg font-semibold text-ink">
                      {result.ok ? "Correct!" : result.skipped ? "Skipped" : "Not quite"}
                    </p>
                    <p className="mt-1 text-sm text-ink/65">
                      {result.skipped ? "You gave up." : `You guessed “${result.guess}”.`} The prompt was{" "}
                      <span className="font-semibold text-ink">“{result.answer}”</span>.
                    </p>
                    {result.ok && !user && (
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-ink/70">
                        <Star className="h-3.5 w-3.5" /> Guest reward pending — sign in to save it.
                        <button type="button" onClick={navigateToLogin} className="text-berry underline">
                          Sign in
                        </button>
                      </p>
                    )}
                  </div>
                  <Button type="button" className="rounded-full" onClick={() => loadDoodle(doodle.prompt)}>
                    Next doodle
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
