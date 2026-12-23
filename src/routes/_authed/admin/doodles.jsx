import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ExternalLink, Lock, Pencil, Search, Trash2, Clock } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";
import StrokeBoard from "@/components/game/StrokeBoard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { archiveDoodle, adminUpdateDoodle } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/admin/doodles")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin Doodles — Doodle Relay" }] }),
  component: AdminDoodlesPage,
});

function AdminDoodlesPage() {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [pageSize] = useState(24);
  const [doodles, setDoodles] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [editGuess, setEditGuess] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const archive = useServerFn(archiveDoodle);
  const updateMeta = useServerFn(adminUpdateDoodle);

  const load = async (q = "", off = 0) => {
    setLoading(true);
    setOffset(off);
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    try {
      const res = await fetch(
        `/api/base44/auth/explore-doodles?q=${encodeURIComponent(q)}&offset=${off}&limit=${pageSize}&show_hidden=1`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      );
      const d = await res.json();
      setDoodles(d.doodles || []);
      setHasMore(!!d.hasMore);
    } catch {
      setDoodles([]);
      setHasMore(false);
    }
    setLoading(false);
  };

  useEffect(() => {
    load("", 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!can(user, "admin_panel")) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
          <Lock className="mx-auto h-8 w-8 text-berry" />
          <h1 className="mt-4 font-display text-xl font-semibold text-ink">Admins only</h1>
          <p className="mt-2 text-sm text-ink/55">Ask another admin to grant access.</p>
        </div>
      </div>
    );
  }

  const startEdit = (d) => {
    setEditingId(d.id);
    setEditPrompt(d.prompt || "");
    setEditGuess(d.guess || "");
  };

  const saveEdit = async (id) => {
    if (!editPrompt.trim()) {
      toast.error("Add a prompt first.");
      return;
    }
    setSavingEdit(true);
    const result = await updateMeta({
      data: { doodleId: id, prompt: editPrompt.trim(), guess: editGuess.trim() },
    }).catch(() => null);
    setSavingEdit(false);
    if (result?.ok) {
      setDoodles((prev) =>
        prev.map((d) =>
          d.id === id ? { ...d, prompt: result.prompt, guess: result.guess } : d,
        ),
      );
      setEditingId("");
      toast.success("Doodle details updated.");
    } else {
      toast.error(result?.message || "Failed to update doodle");
    }
  };

  const takeDown = async (id) => {
    setBusy(id);
    const result = await archive({ data: { targetId: id, targetType: "doodle", reason: "Taken down by admin" } }).catch(() => null);
    setBusy("");
    if (result?.ok) {
      setDoodles((prev) => prev.filter((d) => d.id !== id));
      toast.success("Doodle taken down — archived for 2 weeks");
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
            <p className="text-sm text-ink/55">Search doodles, inspect replays, or take them down (archived for 2 weeks).</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                load(e.target.value, 0);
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
          <>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {doodles.map((d) => (
                <div key={d.id} className="rounded-2xl border border-ink/10 bg-white p-3">
                  <div className="relative mb-2 aspect-[4/3] overflow-hidden rounded-xl border border-ink/10 bg-[#FAFAFF]">
                    <StrokeBoard strokes={d.strokes || []} ar={d.ar || 4 / 3} />
                    {d.hidden && (
                      <div className="absolute top-2 left-2 rounded-full border border-berry/50 bg-berry/10 px-2 py-0.5 text-[0.6rem] font-bold text-berry">
                        <Clock className="h-3 w-3 mr-1" /> Taken down
                      </div>
                    )}
                  </div>
                  {editingId === d.id ? (
                    <div className="mt-2 space-y-2">
                      <div className="space-y-1">
                        <Label htmlFor={`doodle-prompt-${d.id}`}>Prompt</Label>
                        <Input
                          id={`doodle-prompt-${d.id}`}
                          value={editPrompt}
                          onChange={(e) => setEditPrompt(e.target.value)}
                          maxLength={80}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`doodle-guess-${d.id}`}>Guess</Label>
                        <Input
                          id={`doodle-guess-${d.id}`}
                          value={editGuess}
                          onChange={(e) => setEditGuess(e.target.value)}
                          maxLength={80}
                          placeholder="Final guess (optional)"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={savingEdit}
                          onClick={() => saveEdit(d.id)}
                          className="h-7 rounded-full px-2.5 text-xs"
                        >
                          {savingEdit ? "Saving…" : "Save"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingId("")}
                          className="h-7 rounded-full px-2.5 text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink">“{d.prompt}”</p>
                        {d.guess && (
                          <p className="truncate text-xs text-ink/45">→ “{d.guess}”</p>
                        )}
                        <p className="truncate text-xs text-ink/55">by {d.player_name || "Player"}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          onClick={() => startEdit(d)}
                          aria-label="Edit doodle metadata"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button asChild size="sm" variant="ghost" className="h-7 w-7 p-0">
                          <Link to="/doodle/$id" params={{ id: d.id }} aria-label="View doodle">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busy === d.id}
                          onClick={() => takeDown(d.id)}
                          className="h-7 rounded-full px-2.5 text-xs disabled:opacity-50"
                        >
                          <Trash2 className="mr-1 h-3 w-3" /> Take down
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-6 flex items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                disabled={offset <= 0 || busy}
                onClick={() => load(query, Math.max(0, offset - pageSize))}
                className="h-8 rounded-l-none px-3 text-xs disabled:opacity-50"
              >
                Previous
              </Button>
              <span className="text-xs text-ink/50">Showing {offset + 1}–{offset + doodles.length}</span>
              <Button
                type="button"
                size="sm"
                disabled={!hasMore || busy}
                onClick={() => load(query, offset + pageSize)}
                className="h-8 rounded-r-none px-3 text-xs disabled:opacity-50"
              >
                Next
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
