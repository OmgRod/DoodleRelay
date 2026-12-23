import { useEffect, useMemo, useRef, useState } from "react";
import { Coins, Crown, LogIn, Sparkles, Star, Trophy } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { computeRewardBreakdown, levelProgress } from "@/lib/progression";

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

function readGuestProgress() {
  try {
    const raw = window.localStorage.getItem("doodlerelay_guest_progress");
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      xp: Math.max(0, Number(parsed?.xp) || 0),
      points: Math.max(0, Number(parsed?.points) || 0),
      lastDaily: parsed?.lastDaily || null,
    };
  } catch {
    return { xp: 0, points: 0, lastDaily: null };
  }
}

function writeGuestProgress(next) {
  try {
    window.localStorage.setItem("doodlerelay_guest_progress", JSON.stringify(next));
  } catch { /* ignore */ }
}

export default function MatchResults({ state, code }) {
  const { user, refresh, navigateToLogin } = useAuth();
  const results = state.lastResults;
  const own = results?.rewards?.find((row) => row.seat === state.you?.seat) || null;
  const [claim, setClaim] = useState(null);
  const [guest, setGuest] = useState(null);
  const [guestXp, setGuestXp] = useState(0);
  const claimedRef = useRef("");

  useEffect(() => {
    if (!results || !own) return;
    if (user) {
      const key = `${results.id}:${user.id}`;
      if (claimedRef.current === key) return;
      claimedRef.current = key;
      fetch("/api/base44/auth/game-reward", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          roomCode: code || state.code || "room",
          matchId: results.id,
          counts: own.counts,
          crown: own.crown,
          scorePoints: own.scorePoints || 0,
        }),
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            setClaim(data);
            await refresh();
          }
        })
        .catch(() => {});
    } else {
      const guestKey = `${results.id}:guest`;
      if (claimedRef.current === guestKey) return;
      claimedRef.current = guestKey;
      const prev = readGuestProgress();
      const today = new Date().toISOString().slice(0, 10);
      const dailyFirst = prev.lastDaily !== today;
      const reward = computeRewardBreakdown(own.counts, {
        dailyFirst,
        multiplier: 1,
        crowns: own.crown,
        scorePoints: own.scorePoints || 0,
      });
      const next = {
        xp: prev.xp + reward.xp,
        points: prev.points + reward.points,
        lastDaily: dailyFirst ? today : prev.lastDaily,
      };
      writeGuestProgress(next);
      setGuest({ reward, prev, next });
      setGuestXp(prev.xp);
      const timer = setTimeout(() => {
        setGuestXp(next.xp);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [results, own, user, refresh, code, state.code]);

  const breakdown = useMemo(() => {
    if (user) return claim?.breakdown || [];
    return guest?.reward?.rows || [];
  }, [user, claim, guest]);

  if (!results || !own) return null;
  const winners = results.winners || {};
  const saboteur = results.saboteurSeat !== null && results.saboteurSeat !== undefined
    ? state.seats.find((seat) => seat.seat === results.saboteurSeat)
    : null;

  const xpGain = user ? claim?.xpGain || 0 : guest?.reward?.xp || 0;
  const pointsGain = user ? claim?.pointsGain || 0 : guest?.reward?.points || 0;
  const crownsGain = user ? claim?.crownsGain || 0 : own.crown || 0;
  const totalXp = user ? claim?.xp ?? user.xp ?? 0 : guest?.next?.xp ?? 0;
  const totalPoints = user ? claim?.points ?? user.points ?? 0 : guest?.next?.points ?? 0;
  const progress = levelProgress(totalXp);
  const guestPrevProgress = levelProgress(guestXp);
  const barPercent = user ? progress.percent : guestPrevProgress.percent;

  return (
    <section className="rounded-3xl border border-sunny/50 bg-sunny/10 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-berry" />
          <h2 className="font-display text-lg font-semibold text-ink">Match results</h2>
        </div>
        {saboteur && (
          <span className="rounded-full bg-berry/15 px-3 py-1 text-xs font-semibold text-ink">
            Secret Saboteur: {saboteur.name || "Someone"}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {winners.drawing?.winnerSeat !== null && winners.drawing?.winnerSeat !== undefined && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold text-ink">
            <Crown className="h-3.5 w-3.5 text-sunny" /> Best Drawing: {winners.drawing.winnerName}
            {winners.drawing.tie ? " (tie)" : ""} · {winners.drawing.count} vote{winners.drawing.count === 1 ? "" : "s"}
          </span>
        )}
        {winners.guess?.winnerSeat !== null && winners.guess?.winnerSeat !== undefined && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold text-ink">
            <Crown className="h-3.5 w-3.5 text-sunny" /> Funniest Guess: {winners.guess.winnerName}
            {winners.guess.tie ? " (tie)" : ""} · {winners.guess.count} vote{winners.guess.count === 1 ? "" : "s"}
          </span>
        )}
        {!winners.drawing?.winnerSeat && winners.drawing?.winnerSeat !== 0 && !winners.guess?.winnerSeat && winners.guess?.winnerSeat !== 0 && (
          <span className="text-xs text-ink/50">No votes were cast this match.</span>
        )}
        {results.mode === "spotbot" && results.spot && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold text-ink">
            Spot the Bot: {results.spot.topKey ? (results.spot.topWasBot ? "You caught a bot!" : "The bot got away") : "No guesses"}
            {results.spot.topKey ? ` · ${results.spot.topCount} vote${results.spot.topCount === 1 ? "" : "s"}` : ""}
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-ink/10 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/45">
              <Star className="h-3.5 w-3.5" /> Your rewards
            </span>
            {crownsGain > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sunny/25 px-2 py-0.5 text-[10px] font-bold text-ink">
                <Crown className="h-3 w-3" /> +{crownsGain} crown
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-grape/10 p-3">
              <p className="text-[0.6rem] font-bold uppercase tracking-wider text-ink/45">XP</p>
              <p className="font-display text-2xl font-bold text-ink">+{xpGain}</p>
              <p className="text-[0.65rem] text-ink/50">{totalXp} XP total · Level {progress.level}</p>
            </div>
            <div className="rounded-xl bg-sunny/20 p-3">
              <p className="flex items-center gap-1 text-[0.6rem] font-bold uppercase tracking-wider text-ink/45">
                <Coins className="h-3 w-3" /> Points
              </p>
              <p className="font-display text-2xl font-bold text-ink">+{pointsGain}</p>
              <p className="text-[0.65rem] text-ink/50">{totalPoints} Points total</p>
            </div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink/10">
            <div className="h-full rounded-full bg-grape transition-all duration-500" style={{ width: `${barPercent}%` }} />
          </div>
          {breakdown.length > 0 && (
            <ul className="mt-3 space-y-1">
              {breakdown.map((row, i) => (
                <li key={`${row.key}-${i}`} className="flex items-center justify-between text-[0.7rem] text-ink/60">
                  <span>{row.label}{row.count > 1 ? ` ×${row.count}` : ""}</span>
                  <span className="font-semibold text-ink">+{row.xp} XP · +{row.points} pts</span>
                </li>
              ))}
            </ul>
          )}
          {claim?.dailyFirst && (
            <p className="mt-2 text-[0.7rem] font-semibold text-minty">Daily first match bonus applied!</p>
          )}
          {claim?.multiplier > 1 && (
            <p className="mt-1 text-[0.7rem] text-ink/50">Level point multiplier: ×{claim.multiplier}</p>
          )}
        </div>

        <div className="rounded-2xl border border-ink/10 bg-white p-4">
          {user ? (
            <>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/45">
                <Sparkles className="h-3.5 w-3.5" /> Saved to your account
              </p>
              <p className="mt-2 text-sm text-ink/65">
                Progress saved. Keep playing to reach the next level and unlock milestone perks.
              </p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/45">
                <LogIn className="h-3.5 w-3.5" /> Pending guest rewards
              </p>
              <p className="mt-2 text-sm text-ink/65">
                You earned <span className="font-bold text-ink">+{xpGain} XP</span> and{" "}
                <span className="font-bold text-ink">+{pointsGain} Points</span> this match. Sign in so you
                don&apos;t lose them: guests keep playing free, accounts save XP, Points, themes and shop items.
              </p>
              <Button type="button" size="sm" className="mt-3 rounded-full" onClick={navigateToLogin}>
                Sign in to save rewards
              </Button>
              <p className="mt-2 text-[0.65rem] text-ink/45">
                Guest bar preview: Level {levelProgress(guestXp).level} → Level {progress.level}
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
