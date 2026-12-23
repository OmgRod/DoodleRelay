// src/components/game/Lobby.jsx
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bot, Check, Crown, Plus, X, Info, UserPlus, Search, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { TONES } from "@/lib/relay/tones";
import { PROMPT_PACKS, frameClass, isItemOwned, titleName } from "@/lib/progression";
import UserAvatar from "@/components/account/UserAvatar";
import MatchResults from "./MatchResults";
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
  { id: "saboteur", label: "Secret Saboteur" },
  { id: "spotbot", label: "Spot the Bot" },
];
const MODIFIERS = [
  { key: "invisibleInk", label: "Invisible Ink", hint: "Strokes fade after 1 second" },
  { key: "oneLine", label: "One-Line", hint: "No lifting the brush" },
  { key: "noUndo", label: "No Erase / Undo", hint: "Undo and clear are off" },
  { key: "shakyBrush", label: "Shaky Brush", hint: "Wobbly lines" },
  { key: "mirrorMode", label: "Mirror Mode", hint: "Drawing mirrors left and right" },
  { key: "cursedTimer", label: "Cursed Timer", hint: "18s draw / 15s guess" },
];

function scoreFriend(friend, rawQuery) {
  const name = (friend.full_name || "").toLowerCase();
  const q = rawQuery.trim().toLowerCase();
  let score = 0;
  if (!q) {
    score = 1;
  } else if (name === q) {
    score = 100;
  } else if (name.startsWith(q)) {
    score = 80;
  } else if (name.split(/\s+/).some((part) => part.startsWith(q))) {
    score = 70;
  } else if (name.includes(q)) {
    score = 50;
  } else {
    let i = 0;
    for (let j = 0; j < name.length && i < q.length; j++) {
      if (name[j] === q[i]) i++;
    }
    if (i < q.length) return 0;
    score = 20;
  }
  return score + (friend.isOnline ? 2 : 0);
}

function InviteFriendDialog({ open, onOpenChange, roomCode }) {
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [byId, setById] = useState(false);
  const [sendingId, setSendingId] = useState("");
  const [sentIds, setSentIds] = useState({});
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setLoadError("");
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    fetch("/api/base44/auth/friends", {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load friends");
        return Array.isArray(data.friends) ? data.friends : [];
      })
      .then((list) => {
        if (alive) {
          setFriends(list);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (alive) {
          setLoadError(err.message || "Could not load friends");
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const trimmed = query.trim();
  const results = byId
    ? friends.filter((friend) => friend.id === trimmed).slice(0, 1)
    : trimmed
      ? friends
          .map((friend) => ({ friend, score: scoreFriend(friend, trimmed) }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 10)
          .map((item) => item.friend)
      : friends
          .slice()
          .sort((a, b) => Number(!!b.isOnline) - Number(!!a.isOnline))
          .slice(0, 10);

  const sendInvite = async (friend) => {
    if (sendingId) return;
    setSendingId(friend.id);
    try {
      const token =
        window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
      const res = await fetch("/api/base44/auth/invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ toUserId: friend.id, roomCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send invite");
      setSentIds((prev) => ({ ...prev, [friend.id]: true }));
      toast.success(`Invited ${friend.full_name || "friend"}`);
    } catch (err) {
      toast.error(err.message || "Could not send invite");
    } finally {
      setSendingId("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite a friend</DialogTitle>
          <DialogDescription>
            Only mutual followers are friends. Type a name to pick one, or enter a user ID.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-1 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/35" />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={byId ? "Friend's user ID" : "Friend's name"}
              autoFocus
              className="w-full rounded-full border border-ink/15 bg-white py-2 pl-9 pr-3 text-sm text-ink outline-none focus:border-ink/40"
            />
          </div>
          <button
            type="button"
            onClick={() => setById((v) => !v)}
            className={`shrink-0 rounded-full px-3 py-2 text-xs font-semibold transition ${
              byId ? "bg-ink text-paper" : "bg-ink/5 text-ink/60 hover:bg-ink/10"
            }`}
          >
            {byId ? "By ID" : "By name"}
          </button>
        </div>

        <div className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {loading && <p className="py-6 text-center text-xs text-ink/45">Loading friends…</p>}
          {!loading && loadError && (
            <p className="py-6 text-center text-xs text-red-600">{loadError}</p>
          )}
          {!loading && !loadError && results.length === 0 && (
            <p className="py-6 text-center text-xs text-ink/45">
              {friends.length === 0
                ? "No friends yet. Follow someone and follow back to become friends."
                : byId
                  ? trimmed
                    ? "No friend with that user ID."
                    : "Enter a user ID to find a friend."
                  : "No matching friends."}
            </p>
          )}
          {!loading &&
            !loadError &&
            results.map((friend) => {
              const sent = !!sentIds[friend.id];
              return (
                <div
                  key={friend.id}
                  className="flex items-center gap-2.5 rounded-xl border border-ink/10 px-3 py-2"
                >
                  <UserAvatar
                    profileImage={friend.profileImage}
                    name={friend.full_name}
                    size={8}
                    className="h-8 w-8 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {friend.full_name || "Player"}
                    </p>
                    <p className="text-[11px] text-ink/45">
                      {friend.isOnline ? "Online" : "Offline"}
                      {byId ? ` · ${friend.id}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => sendInvite(friend)}
                    disabled={sent || sendingId === friend.id}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      sent
                        ? "bg-minty/20 text-ink"
                        : "bg-ink text-paper hover:bg-ink/90 disabled:opacity-50"
                    }`}
                  >
                    {sent ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Invited
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />{" "}
                        {sendingId === friend.id ? "Sending…" : "Invite"}
                      </>
                    )}
                  </button>
                </div>
              );
            })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Lobby({ code, state, send }) {
  const { user } = useAuth();
  const [activeInfo, setActiveInfo] = useState(null); // 'mode' | 'time' | 'closing' | null
  const [inviteOpen, setInviteOpen] = useState(false);

  const settings = state?.settings || {
    drawSeconds: 60,
    guessSeconds: 45,
    closingStep: false,
    untimed: false,
    invisibleInk: false,
    oneLine: false,
    noUndo: false,
    shakyBrush: false,
    mirrorMode: false,
    cursedTimer: false,
    botStyle: "any",
    promptPack: "default",
    customPrompts: [],
  };
  const [customDraw, setCustomDraw] = useState(String(settings.drawSeconds || 60));
  const [customGuess, setCustomGuess] = useState(String(settings.guessSeconds || 45));
  const [customPromptsText, setCustomPromptsText] = useState((settings.customPrompts || []).join("\n"));
  const seats = Array.isArray(state?.seats) ? state.seats : [];
  const isHost = !!state?.you?.isHost;
  const host = seats.find((seat) => seat.seat === state?.hostSeat);
  const canStart = seats.length >= 2;
  const ownedIds = user?.ownedIds || [];
  const xp = user?.xp || 0;

  const patchSettings = (patch) => {
    send({
      type: "settings",
      drawSeconds: settings.drawSeconds,
      guessSeconds: settings.guessSeconds,
      closingStep: !!settings.closingStep,
      untimed: !!settings.untimed,
      invisibleInk: !!settings.invisibleInk,
      oneLine: !!settings.oneLine,
      noUndo: !!settings.noUndo,
      shakyBrush: !!settings.shakyBrush,
      mirrorMode: !!settings.mirrorMode,
      cursedTimer: !!settings.cursedTimer,
      botStyle: settings.botStyle || "any",
      promptPack: settings.promptPack || "default",
      customPrompts: settings.customPrompts || [],
      ...patch,
    });
  };

  return (
    <div className="grid h-full content-start gap-4 overflow-y-auto pb-2 lg:grid-cols-[1.35fr_1fr]">
      {state?.lastResults && <MatchResults state={state} code={code} />}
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
          Share it however you like - everyone plays in the same room. The invite link is also in
          the top bar.
        </p>

        {user && (
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-2 text-xs font-semibold text-ink transition hover:border-ink/40"
          >
            <UserPlus className="h-3.5 w-3.5" /> Invite a friend
          </button>
        )}

        <div className="mt-6 space-y-1.5">
          {seats.map((seat, i) => (
            <div
              key={seat.seat}
              className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-ink/[0.03]"
            >
              <span className={`inline-flex shrink-0 rounded-full ${frameClass(seat.frame)}`}>
                <UserAvatar
                  profileImage={seat.profileImage}
                  name={seat.name}
                  size={8}
                  className={seat.profileImage ? "border border-ink/15 bg-white h-8 w-8" : `${TONES[i % TONES.length]} h-8 w-8`}
                />
              </span>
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
                {seat.title && (
                  <span className="ml-2 rounded-full bg-grape/10 px-2 py-0.5 text-[0.6rem] font-semibold text-grape">
                    {titleName(seat.title) || seat.title}
                  </span>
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

            {/* Bot personality */}
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink/40">
                Bot personality
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: "any", label: "Any" },
                  { id: "lazy", label: "Lazy Bot" },
                  { id: "tryhard", label: "Tryhard Bot" },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => patchSettings({ botStyle: option.id })}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      (settings.botStyle || "any") === option.id
                        ? "bg-ink text-paper"
                        : "bg-ink/5 text-ink/60 hover:bg-ink/10"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <p className="text-[0.65rem] text-ink/45">
                Lazy bots pick simple cached doodles; tryhard bots pick complex ones. No extra AI cost.
              </p>
            </div>

            {/* Modifiers */}
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink/40">
                Modifiers
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {MODIFIERS.map((mod) => (
                  <button
                    key={mod.key}
                    type="button"
                    title={mod.hint}
                    onClick={() => patchSettings({ [mod.key]: !settings[mod.key] })}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      settings[mod.key]
                        ? "bg-berry text-white"
                        : "bg-ink/5 text-ink/60 hover:bg-ink/10"
                    }`}
                  >
                    {mod.label}
                  </button>
                ))}
              </div>
              <p className="text-[0.65rem] text-ink/45">
                Tap a modifier to toggle it. Active ones change how everyone draws or how long turns last.
              </p>
            </div>

            {/* Custom timers */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="custom-draw" className="text-xs font-semibold text-ink/50">
                  Custom draw seconds (10–300)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="custom-draw"
                    type="number"
                    min="10"
                    max="300"
                    value={customDraw}
                    onChange={(event) => setCustomDraw(event.target.value)}
                    className="w-20 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs text-ink outline-none focus:border-ink/40"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const n = Math.max(10, Math.min(300, Math.round(Number(customDraw) || 60)));
                      setCustomDraw(String(n));
                      patchSettings({ drawSeconds: n, untimed: false });
                    }}
                    className="rounded-full bg-ink/5 px-3 py-1.5 text-xs font-semibold text-ink/70 hover:bg-ink/10"
                  >
                    Set
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="custom-guess" className="text-xs font-semibold text-ink/50">
                  Custom guess seconds (10–180)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="custom-guess"
                    type="number"
                    min="10"
                    max="180"
                    value={customGuess}
                    onChange={(event) => setCustomGuess(event.target.value)}
                    className="w-20 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs text-ink outline-none focus:border-ink/40"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const n = Math.max(10, Math.min(180, Math.round(Number(customGuess) || 45)));
                      setCustomGuess(String(n));
                      patchSettings({ guessSeconds: n });
                    }}
                    className="rounded-full bg-ink/5 px-3 py-1.5 text-xs font-semibold text-ink/70 hover:bg-ink/10"
                  >
                    Set
                  </button>
                </div>
              </div>
            </div>

            {/* Prompt packs */}
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink/40">
                Prompt pack
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {Object.entries(PROMPT_PACKS).map(([key, pack]) => {
                  const owned = isItemOwned(pack, xp, ownedIds);
                  const active = (settings.promptPack || "default") === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!owned}
                      title={owned ? pack.name : "Unlock this pack in the Points Shop"}
                      onClick={() => patchSettings({ promptPack: key })}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40 ${
                        active ? "bg-ink text-paper" : "bg-ink/5 text-ink/60 hover:bg-ink/10"
                      }`}
                    >
                      {!owned && <Lock className="h-3 w-3" />}
                      {pack.name}
                    </button>
                  );
                })}
              </div>
              <p className="text-[0.65rem] text-ink/45">
                {user
                  ? "Unlock more themed packs in the Points Shop."
                  : "Sign in and unlock themed prompt packs in the Points Shop."}
              </p>
            </div>

            {/* Custom prompt list */}
            <div className="space-y-2">
              <label htmlFor="custom-prompts" className="text-xs font-semibold text-ink/50">
                Custom prompt list (optional)
              </label>
              <textarea
                id="custom-prompts"
                value={customPromptsText}
                onChange={(event) => setCustomPromptsText(event.target.value)}
                rows={3}
                maxLength={2400}
                placeholder="One prompt per line, e.g. A cat riding a Roomba"
                className="w-full rounded-xl border border-ink/15 bg-white p-2 text-xs text-ink outline-none focus:border-ink/40"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.65rem] text-ink/45">
                  {(settings.customPrompts || []).length} custom prompt(s) saved. Used for bots and auto-prompts.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const list = customPromptsText
                      .split(/[\n,]+/)
                      .map((value) => value.trim())
                      .filter(Boolean)
                      .slice(0, 30);
                    setCustomPromptsText(list.join("\n"));
                    patchSettings({ customPrompts: list });
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink/5 px-3 py-1.5 text-xs font-semibold text-ink/70 hover:bg-ink/10"
                >
                  <Sparkles className="h-3 w-3" /> Save list
                </button>
              </div>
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
              "Everyone writes a prompt - or pinches one of ours.",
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
            No drawing skills required - in fact, worse drawings make it funnier. Two players
            minimum, twelve maximum. One game takes about ten minutes.
          </p>
        </div>
      </aside>

      <InviteFriendDialog open={inviteOpen} onOpenChange={setInviteOpen} roomCode={code} />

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
                  Competitive variant where correct guesses earn 10 points. Close answers are checked with a
                  Levenshtein similarity match and earn partial points. Both the guesser and the artist earn
                  score points, and signed-in players get those score points added to their account Points.
                  <span className="block mt-2 font-semibold text-ink">Secret Saboteur</span>
                  One player is secretly the saboteur and is revealed at the end.
                  <span className="block mt-2 font-semibold text-ink">Spot the Bot</span>
                  Vote on which drawing in each chain was made by a bot.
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
