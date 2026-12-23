import { Link } from "@tanstack/react-router";
import { Coins, Star } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { levelProgress } from "@/lib/progression";
import { Button } from "@/components/ui/button";

export default function ProgressionCard() {
  const { user } = useAuth();
  if (!user) return null;
  const progress = levelProgress(user.xp || 0);

  return (
    <div className="rounded-2xl border border-grape/25 bg-gradient-to-r from-grape/10 via-sunny/10 to-berry/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
          <Star className="h-4 w-4 text-grape" /> Level {progress.level}
          {user.equipped?.title && (
            <span className="rounded-full bg-white/70 px-2 py-0.5 text-[0.65rem] font-semibold text-grape">
              {user.equipped.title.replace(/^title_/, "").replace(/_/g, " ")}
            </span>
          )}
          {user.crowns > 0 && (
            <span className="text-xs font-medium text-ink/55">· {user.crowns} crowns</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-ink/70">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2.5 py-1">
            <Star className="h-3.5 w-3.5 text-grape" /> {user.xp || 0} XP
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2.5 py-1">
            <Coins className="h-3.5 w-3.5 text-sunny" /> {user.points || 0} Points
          </span>
        </div>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/80">
        <div className="h-full rounded-full bg-grape transition-all" style={{ width: `${progress.percent}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink/60">
          {progress.maxLevel ? "Max level reached." : `${progress.needed} XP to Level ${progress.level + 1}.`}{" "}
          Spend Points on themes, brushes, frames, titles, emoji packs and prompt packs.
        </p>
        <Button variant="outline" size="sm" asChild className="rounded-full">
          <Link to="/shop">
            <Star className="mr-1.5 h-3.5 w-3.5" /> Open Points Shop
          </Link>
        </Button>
      </div>
    </div>
  );
}
