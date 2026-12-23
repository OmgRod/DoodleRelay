import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Bug, Check, Coins, Crown, Lock, Minus, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BRUSHES,
  CATEGORY_LABELS,
  EMOJI_PACKS,
  FRAMES,
  PROMPT_PACKS,
  THEMES,
  TITLES,
  isItemOwned,
  levelProgress,
  normalizeEquipped,
} from "@/lib/progression";

export const Route = createFileRoute("/_authed/admin/debug")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin Debug - Doodle Relay" }] }),
  component: AdminDebugPage,
});

const GROUPS = { theme: THEMES, brush: BRUSHES, frame: FRAMES, title: TITLES, emoji: EMOJI_PACKS, promptPack: PROMPT_PACKS };
const CATEGORIES = ["theme", "brush", "frame", "title", "emoji", "promptPack"];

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

function sourceLabel(item) {
  if (item.source === "default") return "Free default";
  if (item.source === "level") return `Level ${item.level} reward`;
  return `${item.price} Points`;
}

function AdminDebugPage() {
  const { user, refresh } = useAuth();
  const [tab, setTab] = useState("theme");
  const [xpInput, setXpInput] = useState("1000");
  const [pointsInput, setPointsInput] = useState("1000");
  const [busy, setBusy] = useState("");

  if (!can(user, "admin_panel")) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-berry/10">
            <Lock className="h-5 w-5 text-berry" />
          </span>
          <h1 className="mt-4 font-display text-xl font-semibold text-ink">Admins only</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink/55">Your account can't open the admin panel.</p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to the game
          </Link>
        </div>
      </div>
    );
  }

  const xp = user?.xp || 0;
  const points = user?.points || 0;
  const progress = levelProgress(xp);
  const equipped = normalizeEquipped(user);
  const ownedIds = new Set(user?.ownedIds || []);

  const endpoint = async (payload) => {
    const res = await fetch("/api/base44/auth/admin-debug", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Debug action failed");
    return data;
  };

  const grant = async (kind, sign) => {
    const amount = Math.abs(Math.trunc(Number(kind === "xp" ? xpInput : pointsInput) || 0));
    if (!amount) {
      toast.error("Enter an amount first");
      return;
    }
    setBusy(`grant-${kind}-${sign}`);
    try {
      const payload = kind === "xp" ? { action: "grant", xp: sign * amount } : { action: "grant", points: sign * amount };
      const data = await endpoint(payload);
      await refresh();
      toast.success(`XP ${data.xp} · Points ${data.points} · Level ${data.level}`);
    } catch (err) {
      toast.error(err.message || "Could not update stats");
    } finally {
      setBusy("");
    }
  };

  const toggleItem = async (item, wantOwned) => {
    if (!wantOwned && !window.confirm(`Remove ${item.name} from your account?`)) return;
    setBusy(`item-${item.id}`);
    try {
      await endpoint({ action: "item", itemId: item.id, owned: wantOwned });
      await refresh();
      toast.success(wantOwned ? `Added ${item.name}` : `Removed ${item.name}`);
    } catch (err) {
      toast.error(err.message || "Could not update item");
    } finally {
      setBusy("");
    }
  };

  const isEquipped = (item) => {
    if (item.category === "title") return equipped.title === item.id;
    const group = GROUPS[item.category] || {};
    const key = Object.keys(group).find((name) => group[name].id === item.id);
    return equipped[item.category] === key;
  };

  const items = Object.values(GROUPS[tab] || {});

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 transition hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" /> Admin Portal
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-paper">
            <Bug className="h-3.5 w-3.5" /> Debug
          </span>
        </div>

        <div className="mt-6 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-paper">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">Admin debug tools</h1>
            <p className="text-sm text-ink/55">Give yourself XP, Points, and accessories for testing. Changes apply only to your own account.</p>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-ink/10 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink/45">Level</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">{progress.level}</p>
            <p className="text-xs text-ink/50">
              {xp} XP total · {progress.maxLevel ? "Max level reached" : `${progress.needed} XP to level ${progress.level + 1}`}
            </p>
          </div>
          <div className="rounded-2xl border border-ink/10 bg-white p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink/45">
              <Coins className="h-3.5 w-3.5" /> Points
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">{points}</p>
            <p className="text-xs text-ink/50">{ownedIds.size} debug-owned item(s)</p>
          </div>
          <div className="rounded-2xl border border-ink/10 bg-white p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink/45">
              <Crown className="h-3.5 w-3.5" /> Equipped
            </p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {equipped.title ? TITLES[equipped.title]?.name || "Title" : "No title"}
            </p>
            <p className="text-xs capitalize text-ink/50">
              {equipped.theme} theme · {equipped.brush} brush · {equipped.frame} frame
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-ink/10 bg-white p-4">
            <p className="text-sm font-semibold text-ink">Give XP</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Input
                type="number"
                min="1"
                value={xpInput}
                onChange={(e) => setXpInput(e.target.value)}
                className="w-28"
              />
              <Button type="button" size="sm" disabled={!!busy} onClick={() => grant("xp", 1)} className="rounded-full">
                <Plus className="mr-1 h-3.5 w-3.5" /> Add XP
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!!busy}
                onClick={() => grant("xp", -1)}
                className="rounded-full"
              >
                <Minus className="mr-1 h-3.5 w-3.5" /> Remove XP
              </Button>
            </div>
            <p className="mt-2 text-[0.65rem] text-ink/45">Adding XP unlocks level rewards. Removing XP can lock them again.</p>
          </div>

          <div className="rounded-2xl border border-ink/10 bg-white p-4">
            <p className="text-sm font-semibold text-ink">Give Points</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Input
                type="number"
                min="1"
                value={pointsInput}
                onChange={(e) => setPointsInput(e.target.value)}
                className="w-28"
              />
              <Button type="button" size="sm" disabled={!!busy} onClick={() => grant("points", 1)} className="rounded-full">
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Points
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!!busy}
                onClick={() => grant("points", -1)}
                className="rounded-full"
              >
                <Minus className="mr-1 h-3.5 w-3.5" /> Remove Points
              </Button>
            </div>
            <p className="mt-2 text-[0.65rem] text-ink/45">Points can be spent in the Points Shop.</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setTab(category)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                tab === category ? "border-ink bg-ink text-paper" : "border-ink/15 bg-white text-ink/60 hover:text-ink"
              }`}
            >
              {CATEGORY_LABELS[category]}
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const owned = isItemOwned(item, xp, ownedIds);
            const explicitOwned = ownedIds.has(item.id);
            const levelOwned = item.source === "level" && progress.level >= (item.level || 1);
            const revoked = ownedIds.has(`revoked:${item.id}`);
            const active = isEquipped(item);
            const rowBusy = busy === `item-${item.id}`;
            return (
              <div key={item.id} className="flex flex-col rounded-2xl border border-ink/10 bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">{item.name}</p>
                    <p className="text-[0.65rem] text-ink/45">{sourceLabel(item)}</p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    {active && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-minty/20 px-2 py-0.5 text-[10px] font-bold text-ink">
                        <Check className="h-3 w-3" /> Equipped
                      </span>
                    )}
                    {revoked && (
                      <span className="rounded-full bg-berry/15 px-2 py-0.5 text-[10px] font-semibold text-berry">
                        Debug removed
                      </span>
                    )}
                    {owned && !explicitOwned && !revoked && (
                      <span className="rounded-full bg-ink/10 px-2 py-0.5 text-[10px] font-semibold text-ink/55">
                        {levelOwned ? `Level ${item.level}` : "Default"}
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex-1" />
                {item.source === "default" ? (
                  <Button type="button" size="sm" variant="outline" disabled className="rounded-full">
                    Default
                  </Button>
                ) : owned ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={rowBusy}
                    onClick={() => toggleItem(item, false)}
                    className="rounded-full text-berry"
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={rowBusy}
                    onClick={() => toggleItem(item, true)}
                    className="rounded-full"
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Add to account
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
