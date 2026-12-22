import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, Lock, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can, OWNER_EMAIL } from "@/lib/permissions";
import StrokeBoard from "@/components/game/StrokeBoard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authed/admin/doodles")({
  ssr: false,
  head: () => ({ meta: [{ title: "Doodles — Admin" }] }),
  component: AdminDoodlesPage,
});

function AdminDoodlesPage() {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [doodles, setDoodles] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = (q = "") => {
    setLoading(true);
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    fetch(`/api/base44/auth/explore-doodles?q=${encodeURIComponent(q)}&limit=30`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((d) => {
        setDoodles(d.doodles || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    load("");
  }, []);

  if (!can(user, "admin_panel")) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
          <Lock className="mx-auto h-8 w-8 text-berry" />
          <h1 className="mt-4 font-display text-xl font-semibold text-ink">Admins only</h1>
          <p className="mt-2 text-sm text-ink/55">Contact {OWNER_EMAIL}.</p>
        </div>
      </div>
    );
  }

  const takeDown = async (id) => {
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    const res = await fetch("/api/base44/auth/admin-action", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action: "delete_doodle", targetId: id }),
    });
    if (res.ok) {
      setDoodles((prev) => prev.filter((d) => d.id !== id));
      toast.success("Doodle taken down");
    } else {
      toast.error("Failed to take down doodle");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 transition hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Admin Portal
        </Link>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">Doodles Moderation</h1>
            <p className="text-sm text-ink/55">Search user doodles, inspect replays, or take them down.</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                load(e.target.value);
              }}
              placeholder="Search prompts or players…"
              className="pl-9"
            />
          </div>
        </div>

        {loading ? (
          <p className="mt-8 text-sm text-ink/55">Loading doodles…</p>
        ) : doodles.length === 0 ? (
          <p className="mt-8 text-sm text-ink/55">No doodles found.</p>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {doodles.map((d) => (
              <div key={d.id} className="rounded-2xl border border-ink/10 bg-white p-3">
                <div
                  className="relative aspect-[4/3] overflow-hidden rounded-xl border border-ink/10"
                  style={{ backgroundColor: "#ffffff" }}
                >
                  <StrokeBoard strokes={d.strokes || []} ar={d.ar || 4 / 3} />
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">“{d.prompt}”</p>
                    <p className="truncate text-xs text-ink/55">by {d.player_name || "Player"}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button asChild size="sm" variant="ghost" className="h-7 w-7 p-0">
                      <Link to="/doodle/$id" params={{ id: d.id }} aria-label="View doodle">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => takeDown(d.id)}
                      className="h-7 rounded-full px-2.5 text-xs"
                    >
                      <Trash2 className="mr-1 h-3 w-3" /> Take down
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
