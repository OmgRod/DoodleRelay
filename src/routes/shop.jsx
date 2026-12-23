import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, ChevronDown, Coins, Crown, Gift, Lock, ShoppingBag, Sparkles } from "lucide-react";
import { toast } from "sonner";
import TopNav from "@/components/TopNav";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import {
  AFFILIATE_MAX,
  AFFILIATE_REWARD,
  CATEGORY_LABELS,
  LEVEL_UNLOCKS,
  SHOP_ITEMS,
  THEMES,
  BRUSHES,
  FRAMES,
  TITLES,
  EMOJI_PACKS,
  PROMPT_PACKS,
  applyTheme,
  isItemOwned,
  levelProgress,
  normalizeEquipped,
} from "@/lib/progression";

export const Route = createFileRoute("/shop")({
  ssr: false,
  head: () => ({ meta: [{ title: "Points Shop - Doodle Relay" }] }),
  component: ShopPage,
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

function ItemPreview({ item }) {
  if (item.category === "theme") {
    const colors = item.preview || {
      "theme-light": ["#FAFAFF", "#2C2249", "#FF488A"],
      "theme-dark": ["#17141F", "#F1EEF8", "#FF5C9D"],
      "theme-retro": ["#F8EBC8", "#1B2A4A", "#E4572E"],
      "theme-pastel": ["#FDF2FA", "#4A335E", "#C084FC"],
      "theme-oled": ["#000000", "#F2F2F2", "#FF3B7F"],
    }[item.id] || ["#fff", "#2C2249", "#FF488A"];
    return (
      <div className="flex h-16 items-center gap-1.5 rounded-xl border border-ink/10 p-2" style={{ background: colors[0] }}>
        <span className="h-8 w-8 rounded-lg" style={{ background: colors[1] }} />
        <span className="h-8 w-8 rounded-lg" style={{ background: colors[2] }} />
        <span className="ml-1 h-2 flex-1 rounded-full" style={{ background: colors[1], opacity: 0.5 }} />
      </div>
    );
  }
  if (item.category === "brush") {
    return (
      <div className="flex h-16 items-center gap-1 rounded-xl border border-ink/10 bg-white p-2">
        {(item.colors || []).slice(0, 8).map((hex, i) => (
          <span key={i} className="h-6 w-6 rounded-full border border-ink/10" style={{ background: hex }} />
        ))}
      </div>
    );
  }
  if (item.category === "emoji") {
    return (
      <div className="flex h-16 items-center justify-center gap-2 rounded-xl border border-ink/10 bg-white text-2xl">
        {(item.emojis || []).map((e) => (
          <span key={e}>{e}</span>
        ))}
      </div>
    );
  }
  if (item.category === "frame") {
    const ring = item.preview || {
      "frame-none": "border-ink/15",
      "frame-gold": "border-amber-400",
      "frame-pulse": "border-fuchsia-500",
      "frame-bronze": "border-amber-700",
      "frame-aurora": "border-teal-400",
      "frame-legend": "border-berry",
    }[item.id] || "border-ink/15";
    return (
      <div className="grid h-16 place-items-center rounded-xl border border-ink/10 bg-white">
        <div className={`grid h-11 w-11 place-items-center rounded-full border-4 ${ring} bg-grape text-sm font-bold text-white`}>
          DR
        </div>
      </div>
    );
  }
  if (item.category === "title") {
    return (
      <div className="grid h-16 place-items-center rounded-xl border border-ink/10 bg-white px-2">
        <span className="rounded-full bg-ink px-3 py-1 text-xs font-bold text-paper">{item.name}</span>
      </div>
    );
  }
  return (
    <div className="grid h-16 place-items-center rounded-xl border border-ink/10 bg-white px-2 text-center text-xs font-semibold text-ink/65">
      Extra prompts for your lobby
    </div>
  );
}

function ShopPage() {
  const { user, refresh, navigateToLogin } = useAuth();
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState("theme");
  const [showRewards, setShowRewards] = useState(false);

  const xp = user?.xp || 0;
  const points = user?.points || 0;
  const progress = levelProgress(xp);
  const equipped = normalizeEquipped(user);
  const ownedIds = new Set(user?.ownedIds || []);
  const unlockedRewards = LEVEL_UNLOCKS.filter((u) => progress.level >= u.level);
  const nextReward = LEVEL_UNLOCKS.find((u) => u.level > progress.level);

  const buy = async (item) => {
    if (!user) {
      navigateToLogin();
      return;
    }
    setBusy(item.id);
    try {
      const res = await fetch("/api/base44/auth/shop-buy", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ itemId: item.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not buy that item");
      await refresh();
      toast.success(`Bought ${item.name}!`);
    } catch (err) {
      toast.error(err.message || "Could not buy that item");
    } finally {
      setBusy("");
    }
  };

  const equip = async (category, item) => {
    if (!user) {
      navigateToLogin();
      return;
    }
    const itemId = item ? item.id : null;
    setBusy(itemId || `unequip-${category}`);
    try {
      const res = await fetch("/api/base44/auth/shop-equip", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ category, itemId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not equip that item");
      if (category === "theme" && data.equipped?.theme) applyTheme(data.equipped.theme);
      await refresh();
      toast.success(item ? `${item.name} equipped!` : "Title removed");
    } catch (err) {
      toast.error(err.message || "Could not equip that item");
    } finally {
      setBusy("");
    }
  };

  const isEquipped = (item) => {
    if (item.category === "theme") return equipped.theme === Object.keys(THEMES).find((k) => THEMES[k].id === item.id);
    if (item.category === "brush") return equipped.brush === Object.keys(BRUSHES).find((k) => BRUSHES[k].id === item.id);
    if (item.category === "frame") return equipped.frame === Object.keys(FRAMES).find((k) => FRAMES[k].id === item.id);
    if (item.category === "title") return equipped.title === item.id;
    if (item.category === "emoji") return equipped.emoji === Object.keys(EMOJI_PACKS).find((k) => EMOJI_PACKS[k].id === item.id);
    if (item.category === "promptPack") return equipped.promptPack === Object.keys(PROMPT_PACKS).find((k) => PROMPT_PACKS[k].id === item.id);
    return false;
  };

  const items = Object.values(GROUPS[tab] || {});

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-ink">Points Shop</h1>
            <p className="mt-1 text-sm text-ink/55">
              Earn XP and Points in matches. Levels unlock milestone perks; Points buy cosmetics. Score
              mode points also go straight to your account Points. Invite friends for free XP and Points!
            </p>
          </div>
          {user ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sunny/50 bg-sunny/15 px-3 py-1.5 text-sm font-bold text-ink">
                <Coins className="h-4 w-4" /> {points} pts
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-grape/30 bg-grape/10 px-3 py-1.5 text-sm font-bold text-ink">
                <Crown className="h-4 w-4" /> {user.crowns || 0}
              </span>
            </div>
          ) : (
            <Button onClick={navigateToLogin} className="rounded-full">
              Sign in to earn &amp; buy
            </Button>
          )}
        </div>

        <Link
          to="/account/affiliate"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-grape/30 bg-gradient-to-r from-grape/10 via-sunny/15 to-berry/10 px-4 py-3 text-xs font-semibold text-ink transition hover:border-grape/60"
        >
          <span className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-grape" />
            Invite friends! You and each new friend get +{AFFILIATE_REWARD.xp} XP and +{AFFILIATE_REWARD.points} Points.
          </span>
          <span className="text-grape">Get your invite link · up to {AFFILIATE_MAX} friends →</span>
        </Link>

        <div className="mt-5 rounded-2xl border border-ink/10 bg-white p-4">
          {user ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-ink">
                  Level {progress.level} {user.equipped?.title ? `· ${TITLES[user.equipped.title]?.name || ""}` : ""}
                </p>
                <p className="text-xs text-ink/50">
                  {progress.xp} XP total · {progress.maxLevel ? "Max level reached" : `${progress.needed} XP to level ${progress.level + 1}`}
                </p>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-ink/10">
                <div className="h-full rounded-full bg-grape transition-all" style={{ width: `${progress.percent}%` }} />
              </div>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-ink/60">
              <Lock className="h-4 w-4" /> Guests can play free. Sign in to save XP, levels, Points, themes and shop items.
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3">
            <p className="text-xs text-ink/55">
              {unlockedRewards.length} of {LEVEL_UNLOCKS.length} level rewards unlocked
              {nextReward ? ` · Next: Lv ${nextReward.level} ${nextReward.name}` : " · All rewards unlocked"}
            </p>
            <button
              type="button"
              onClick={() => setShowRewards((value) => !value)}
              aria-expanded={showRewards}
              className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-ink/65 transition hover:border-ink/30 hover:text-ink"
            >
              {showRewards ? "Hide rewards" : "View all rewards"}
              <ChevronDown className={`h-3.5 w-3.5 transition ${showRewards ? "rotate-180" : ""}`} />
            </button>
          </div>
          {showRewards && (
            <div className="mt-3 max-h-56 overflow-y-auto rounded-xl border border-ink/10 bg-background/60 p-2">
              <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {LEVEL_UNLOCKS.map((u) => {
                  const unlocked = progress.level >= u.level;
                  return (
                    <span
                      key={`${u.level}-${u.itemId || u.name}`}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium ${
                        unlocked ? "bg-minty/15 text-ink" : "text-ink/45"
                      }`}
                    >
                      {unlocked ? <Check className="h-3 w-3 shrink-0" /> : <Lock className="h-3 w-3 shrink-0" />}
                      <span className="font-semibold">Lv {u.level}</span>
                      <span className="truncate">{u.name}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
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

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const owned = isItemOwned(item, xp, ownedIds);
            const canAfford = points >= item.price;
            const active = isEquipped(item);
            const offSale = item.source === "level";
            const lockedByLevel = offSale && !owned;
            return (
              <div key={item.id} className="flex flex-col rounded-2xl border border-ink/10 bg-white p-4">
                <ItemPreview item={item} />
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-base font-semibold text-ink">{item.name}</p>
                    <p className="text-xs text-ink/45">
                      {item.source === "default"
                        ? "Free default"
                        : offSale
                          ? lockedByLevel
                            ? `Off sale - unlocks at level ${item.level}`
                            : `Off sale - level ${item.level} reward`
                          : `${item.price} Points`}
                    </p>
                  </div>
                  {offSale && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-ink/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink/55">
                      <Lock className="h-3 w-3" /> Off sale
                    </span>
                  )}
                </div>
                <div className="mt-3 flex-1" />
                {active ? (
                  <Button type="button" size="sm" variant="outline" disabled className="rounded-full">
                    <Check className="mr-1.5 h-3.5 w-3.5" /> Equipped
                  </Button>
                ) : offSale && !owned ? (
                  <Button type="button" size="sm" variant="outline" disabled className="rounded-full">
                    <Lock className="mr-1.5 h-3.5 w-3.5" /> Off sale · Unlocks at level {item.level}
                  </Button>
                ) : owned ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => equip(item.category, item)}
                    disabled={busy === item.id}
                    className="rounded-full"
                  >
                    <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Equip
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => buy(item)}
                    disabled={busy === item.id || (!user ? false : !canAfford)}
                    className="rounded-full"
                  >
                    <ShoppingBag className="mr-1.5 h-3.5 w-3.5" />
                    {!user ? "Sign in to buy" : canAfford ? `Buy · ${item.price} pts` : `Need ${item.price - points} more pts`}
                  </Button>
                )}
              </div>
            );
          })}
        </div>

        {tab === "title" && user?.equipped?.title && (
          <div className="mt-4">
            <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => equip("title", null)}>
              Remove title
            </Button>
          </div>
        )}

        <p className="mt-8 text-xs text-ink/45">
          Shop items are cosmetic and saved to your account. {SHOP_ITEMS.length} items in stock.
        </p>
      </div>
    </div>
  );
}
