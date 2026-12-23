import { useEffect, useState } from "react";
import { Check, Coins, Copy, Gift, Share2, Sparkles, Star, Users } from "lucide-react";
import { toast } from "sonner";
import { AFFILIATE_MAX, AFFILIATE_REWARD } from "@/lib/progression";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function authHeaders() {
  const token =
    typeof window !== "undefined"
      ? window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token")
      : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const el = document.createElement("textarea");
  el.value = text;
  el.style.position = "fixed";
  el.style.opacity = "0";
  document.body.appendChild(el);
  el.select();
  document.execCommand("copy");
  document.body.removeChild(el);
}

const STATUS_LABEL = {
  rewarded: "Rewarded",
  pending: "Waiting for verification",
  rejected: "Not counted",
};

export default function AffiliateCard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/base44/auth/affiliate", { headers: authHeaders() });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not load your invite link");
      setData(body);
    } catch (err) {
      setError(err.message || "Could not load your invite link");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const link = data?.link || "";

  const copy = async (value, label) => {
    if (!value) return;
    try {
      await copyText(value);
      setCopied(label);
      toast.success(label === "code" ? "Invite code copied!" : "Invite link copied! Share it with friends.");
      setTimeout(() => setCopied(""), 1800);
    } catch {
      toast.error("Could not copy. Select the link and copy it manually.");
    }
  };

  const share = async () => {
    if (!link) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Doodle Relay",
          text: `Join me on Doodle Relay! Sign up with my link and we both get +${AFFILIATE_REWARD.xp} XP and +${AFFILIATE_REWARD.points} Points.`,
          url: link,
        });
        return;
      } catch { /* fall back to copy */ }
    }
    copy(link, "link");
  };

  const max = data?.max ?? AFFILIATE_MAX;
  const reward = data?.reward || AFFILIATE_REWARD;
  const rewarded = data?.rewardedCount || 0;
  const slotsLeft = data?.slotsLeft ?? Math.max(0, max - rewarded);

  return (
    <section className="overflow-hidden rounded-3xl border border-grape/30 bg-gradient-to-br from-grape/15 via-sunny/15 to-berry/10 p-5 text-ink">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-sm">
            <Gift className="h-5 w-5 text-grape" />
          </span>
          <div>
            <p className="text-[0.6rem] font-bold uppercase tracking-[0.18em] text-ink/45">Affiliate program</p>
            <h3 className="font-display text-xl font-bold leading-tight text-ink sm:text-2xl">
              Invite friends — you both get +{reward.xp} XP and +{reward.points} Points
            </h3>
            <p className="mt-1 max-w-2xl text-xs text-ink/65">
              Every new player who signs up with your link and verifies their email gives you both a
              generous welcome bonus. You can earn this for up to {max} friends. All signed-in players
              can join the program. Rewards are saved automatically to your account Points — spend them
              in the Points Shop on themes, brushes, frames, titles and more.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5 text-xs font-bold text-ink">
          <Users className="h-3.5 w-3.5 text-grape" /> {rewarded} / {max} friends rewarded
        </span>
      </div>

      {loading ? (
        <p className="mt-4 rounded-2xl bg-white/70 p-4 text-sm text-ink/55">Loading your invite link…</p>
      ) : error ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-white/75 p-4 text-sm text-ink/65">
          <span>{error}</span>
          <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={load}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink/65">Your affiliate signup link</p>
                <p className="text-[0.7rem] font-semibold text-ink/55">
                  {slotsLeft} of {max} spots left
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  readOnly
                  value={link}
                  onFocus={(event) => event.target.select()}
                  aria-label="Your affiliate signup link"
                  className="h-10 flex-1 border-ink/15 bg-white font-mono text-xs text-ink"
                />
                <Button type="button" className="h-10 rounded-full px-4" onClick={() => copy(link, "link")}>
                  {copied === "link" ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
                  {copied === "link" ? "Copied!" : "Copy link"}
                </Button>
                <Button type="button" variant="outline" className="h-10 rounded-full px-4" onClick={share}>
                  <Share2 className="mr-1.5 h-4 w-4" /> Share
                </Button>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-ink/10 bg-white/75 px-3.5 py-2.5">
              <div>
                <p className="text-[0.6rem] font-bold uppercase tracking-wide text-ink/45">Invite code</p>
                <p className="font-mono text-sm font-bold tracking-wider text-ink">{data?.code}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-full"
                onClick={() => copy(data?.code || "", "code")}
              >
                {copied === "code" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-ink/10 bg-white/75 p-3">
              <p className="flex items-center gap-1.5 text-[0.6rem] font-bold uppercase tracking-wide text-ink/45">
                <Sparkles className="h-3.5 w-3.5" /> Your friend gets
              </p>
              <p className="mt-1 font-display text-lg font-bold text-ink">+{reward.xp} XP</p>
              <p className="text-xs text-ink/60">+{reward.points} Points after email verification</p>
            </div>
            <div className="rounded-2xl border border-ink/10 bg-white/75 p-3">
              <p className="flex items-center gap-1.5 text-[0.6rem] font-bold uppercase tracking-wide text-ink/45">
                <Star className="h-3.5 w-3.5" /> You get
              </p>
              <p className="mt-1 font-display text-lg font-bold text-ink">+{reward.xp} XP</p>
              <p className="text-xs text-ink/60">+{reward.points} Points for each verified friend</p>
            </div>
            <div className="rounded-2xl border border-ink/10 bg-white/75 p-3">
              <p className="flex items-center gap-1.5 text-[0.6rem] font-bold uppercase tracking-wide text-ink/45">
                <Coins className="h-3.5 w-3.5" /> Earned from invites
              </p>
              <p className="mt-1 font-display text-lg font-bold text-ink">+{data?.totalEarnedPoints || 0} Points</p>
              <p className="text-xs text-ink/60">+{data?.totalEarnedXp || 0} XP total so far</p>
            </div>
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/70">
            <div
              className="h-full rounded-full bg-grape transition-all"
              style={{ width: `${Math.min(100, Math.round((rewarded / max) * 100))}%` }}
            />
          </div>

          {data?.referrals?.length > 0 ? (
            <div className="mt-4 rounded-2xl border border-ink/10 bg-white/75 p-3">
              <p className="mb-2 text-xs font-bold text-ink/65">Your invited players</p>
              <ul className="space-y-1.5">
                {data.referrals.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">{row.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[0.65rem] font-semibold ${
                        row.status === "rewarded"
                          ? "bg-minty/25 text-ink"
                          : row.status === "pending"
                            ? "bg-sunny/30 text-ink"
                            : "bg-ink/10 text-ink/50"
                      }`}
                    >
                      {STATUS_LABEL[row.status] || row.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-xs text-ink/55">
              No invites yet. Share your link with friends who want to try Doodle Relay. Rewards only
              count for new accounts with a verified email; alt accounts on the same network do not count.
            </p>
          )}

          <p className="mt-3 text-[0.7rem] text-ink/50">
            Limit: {max} rewarded friends per account. Rewards are added to both accounts when the new player
            verifies their email. You can find your invite link here at any time.
          </p>
        </>
      )}
    </section>
  );
}
