import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Flag, Heart, Pause, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import TopNav from "@/components/TopNav";
import ReportDialog from "@/components/ReportDialog";
import StrokeBoard from "@/components/game/StrokeBoard";
import { sliceStrokesByPoints, totalStrokePoints } from "@/lib/relay/animateStrokes";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/doodle/$id")({
  ssr: false,
  head: ({ loaderData }) => {
    const d = loaderData?.doodle;
    const title = d?.prompt ? `“${d.prompt}” — Doodle Relay` : "Doodle Replay — Doodle Relay";
    const descParts = [];
    if (d?.player_name) descParts.push(`Drawn by ${d.player_name}`);
    if (d?.guess) descParts.push(`Guessed: “${d.guess}”`);
    const description = descParts.join(" · ") || "Watch this doodle drawn live stroke-by-stroke on Doodle Relay.";
    return {
      meta: [
        { title },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  loader: async ({ params }) => {
    let viewer;
    try { viewer = await base44.auth.me().catch(() => null); } catch { /* viewer stays null */ }
    const isAdmin = !!viewer && (viewer.role === "admin" || Array.isArray(viewer.permissions) && viewer.permissions.includes("admin_panel"));

    const showcase = await base44.entities.ShowcaseDoodle.get(params.id).catch(() => null);
    if (showcase && showcase.id) return { doodle: showcase, takenDown: false };
    const regular = await base44.entities.Doodle.get(params.id).catch(() => null);
    if (regular && regular.hidden && !isAdmin) return { doodle: null, takenDown: true };
    let doodle = regular || null;
    if (doodle && !doodle.guess && doodle.room_code === "SHOWCASE") {
      const sc = await base44.entities.ShowcaseDoodle.list("-created_date", 50).catch(() => null);
      const list = Array.isArray(sc) ? sc : sc?.items || [];
      const match = list.find((s) => s.prompt === doodle.prompt);
      if (match?.guess) doodle = { ...doodle, guess: match.guess };
    }
    return { doodle, takenDown: false };
  },
  component: DoodleReplayPage,
});

function DoodleReplayPage() {
  const { doodle, takenDown } = Route.useLoaderData();
  const { user } = useAuth();
  const total = totalStrokePoints(doodle?.strokes || []);
  const [pointLimit, setPointLimit] = useState(total);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [likes, setLikes] = useState({ count: 0, liked: false });

  useEffect(() => {
    if (!doodle?.id) return;
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    fetch(`/api/base44/auth/doodle-likes-${encodeURIComponent(doodle.id)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((d) => setLikes({ count: d.count || 0, liked: !!d.liked }))
      .catch(() => {});
  }, [doodle?.id]);

  const toggleLike = async () => {
    if (!user || !doodle?.id) return;
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    const res = await fetch("/api/base44/auth/like-doodle", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ doodleId: doodle.id }),
    });
    if (res.ok) {
      const data = await res.json();
      setLikes({ count: data.count || 0, liked: !!data.liked });
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Could not update the like. Try again.");
    }
  };

  useEffect(() => {
    if (!playing || !total) return undefined;
    let pauseTicks = 0;
    const id = setInterval(() => {
      setPointLimit((c) => {
        if (c >= total) {
          if (pauseTicks < 80) {
            pauseTicks += 1;
            return total;
          }
          pauseTicks = 0;
          return 0;
        }
        return Math.min(total, c + Math.max(1, Math.round(speed * 2)));
      });
    }, 25);
    return () => clearInterval(id);
  }, [playing, speed, total]);

  if (takenDown) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="text-center">
          <p className="font-display text-xl font-bold text-ink">This doodle has been taken down</p>
          <p className="mt-2 text-sm text-ink/55">It was removed by an admin and is no longer visible.</p>
          <Link to="/" className="mt-4 inline-block text-sm text-berry hover:underline">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  const reportDoodle = async () => {
    if (!user || !doodle?.id) return;
    const reason = window.prompt("Why are you reporting this doodle?");
    if (!reason?.trim()) return;
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    const res = await fetch("/api/base44/auth/report", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ targetType: "doodle", targetId: doodle.id, reason: reason.trim() }),
    });
    if (res.ok) toast.success("Report submitted. Thank you!");
    else toast.error("Failed to submit report");
  };

  if (!doodle) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="text-center">
          <p className="font-display text-xl font-bold text-ink">Doodle not found</p>
          <Link to="/" className="mt-4 inline-block text-sm text-berry hover:underline">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="space-y-5 rounded-3xl border border-ink/10 bg-white p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink/45">Round 1 · The Prompt</p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink">“{doodle.prompt}”</h1>
            {doodle.created_by_id && (
              <p className="mt-1 text-xs text-ink/55">
                Drawn by{" "}
                <Link to="/u/$id" params={{ id: doodle.created_by_id }} className="font-semibold text-ocean hover:underline">
                  {doodle.player_name || "Player"}
                </Link>
              </p>
            )}
          </div>

          <div
            className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-ink/10"
            style={{ backgroundColor: "#ffffff" }}
          >
            <StrokeBoard
              strokes={sliceStrokesByPoints(doodle.strokes || [], pointLimit)}
              ar={doodle.ar || 4 / 3}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPlaying((p) => !p)}
                className="rounded-full"
              >
                {playing ? <Pause className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
                {playing ? "Pause" : "Play"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setPointLimit(0);
                  setPlaying(true);
                }}
                className="rounded-full"
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Restart
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={likes.liked ? "default" : "outline"}
                onClick={toggleLike}
                disabled={!user}
                className="h-7 rounded-full px-2.5 text-xs"
              >
                <Heart className={`mr-1 h-3.5 w-3.5 ${likes.liked ? "fill-current" : ""}`} />
                {likes.count}
              </Button>
              {user && <ReportDialog targetType="doodle" targetId={doodle.id} />}
              {[0.5, 1, 2, 4].map((s) => (
                <Button
                  key={s}
                  type="button"
                  size="sm"
                  variant={speed === s ? "default" : "outline"}
                  onClick={() => setSpeed(s)}
                  className="h-7 rounded-full px-2.5 text-xs"
                >
                  {s}x
                </Button>
              ))}
            </div>
          </div>

          {doodle.guess && (
            <div className="border-t border-ink/10 pt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-ink/45">Round 3 · The Guess</p>
              <p className="mt-1 font-display text-xl font-semibold text-ink">“{doodle.guess}”</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
