import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Heart, Search } from "lucide-react";
import TopNav from "@/components/TopNav";
import { useAuth } from "@/lib/AuthContext";
import StrokeBoard from "@/components/game/StrokeBoard";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/explore")({
  ssr: false,
  head: () => ({ meta: [{ title: "Explore Doodles — Doodle Relay" }] }),
  component: ExplorePage,
});

function ExplorePage() {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [doodles, setDoodles] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadDoodles = (q = "") => {
    setLoading(true);
    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token")
        : null;
    fetch(`/api/base44/auth/explore-doodles?q=${encodeURIComponent(q)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((data) => {
        setDoodles(data.doodles || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    loadDoodles("");
  }, []);

  const toggleLike = async (doodleId) => {
    if (!user) return;
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    const res = await fetch("/api/base44/auth/like-doodle", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ doodleId }),
    });
    if (res.ok) {
      const data = await res.json();
      setDoodles((prev) =>
        prev.map((d) => (d.id === doodleId ? { ...d, liked: data.liked, likeCount: data.count } : d)),
      );
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">Explore Doodles</h1>
            <p className="text-sm text-ink/55">Search drawings by prompt or player, like them, and watch replays.</p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadDoodles(query);
            }}
            className="relative w-full sm:w-72"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                loadDoodles(e.target.value);
              }}
              placeholder="Search prompts or players…"
              className="pl-9"
            />
          </form>
        </div>

        {loading ? (
          <p className="mt-8 text-sm text-ink/55">Loading doodles…</p>
        ) : doodles.length === 0 ? (
          <p className="mt-8 text-sm text-ink/55">No doodles found.</p>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {doodles.map((d) => (
              <div key={d.id} className="rounded-2xl border border-ink/10 bg-white p-3">
                <Link to="/doodle/$id" params={{ id: d.id }} className="block">
                  <div
                    className="aspect-[4/3] overflow-hidden rounded-xl border border-ink/10"
                    style={{ backgroundColor: "#ffffff" }}
                  >
                    <StrokeBoard strokes={d.strokes || []} ar={d.ar || 4 / 3} />
                  </div>
                </Link>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link to="/doodle/$id" params={{ id: d.id }} className="block truncate text-xs font-semibold text-ink hover:underline">
                      “{d.prompt}”
                    </Link>
                    {d.created_by_id ? (
                      <Link to="/u/$id" params={{ id: d.created_by_id }} className="block truncate text-xs text-ink/55 hover:underline">
                        by {d.player_name || "Player"}
                      </Link>
                    ) : (
                      <p className="truncate text-xs text-ink/55">by {d.player_name || "Player"}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleLike(d.id)}
                    disabled={!user}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                      d.liked
                        ? "border-berry/30 bg-berry/10 text-berry"
                        : "border-ink/15 text-ink/60 hover:border-ink/35 hover:text-ink"
                    }`}
                  >
                    <Heart className={`h-3 w-3 ${d.liked ? "fill-current" : ""}`} />
                    {d.likeCount || 0}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
