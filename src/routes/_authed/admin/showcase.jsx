import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Lock, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";
import DoodleCanvas from "@/components/game/DoodleCanvas";
import DrawToolbar from "@/components/game/DrawToolbar";
import StrokeBoard from "@/components/game/StrokeBoard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hasProfanity } from "@/lib/profanity";

export const Route = createFileRoute("/_authed/admin/showcase")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin Showcase - Doodle Relay" }] }),
  loader: async () => {
    const [res, userRes] = await Promise.all([
      base44.entities.ShowcaseDoodle.list("-created_date", 30).catch(() => ({ items: [] })),
      base44.entities.Doodle.list("-created_date", 30).catch(() => ({ items: [] })),
    ]);
    return {
      items: Array.isArray(res) ? res : res?.items || [],
      userDoodles: Array.isArray(userRes) ? userRes : userRes?.items || [],
    };
  },
  component: AdminShowcasePage,
});

function AdminShowcasePage() {
  const { items: initialItems, userDoodles } = Route.useLoaderData();
  const { user } = useAuth();
  const [items, setItems] = useState(initialItems);
  const [prompt, setPrompt] = useState("");
  const [guess, setGuess] = useState("");
  const [strokes, setStrokes] = useState([]);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [editGuess, setEditGuess] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  if (!can(user, "admin_panel")) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-berry/10">
            <Lock className="h-5 w-5 text-berry" />
          </span>
          <h1 className="mt-4 font-display text-xl font-semibold text-ink">Admins only</h1>
          <p className="mt-2 text-sm text-ink/55">
            Ask another admin to grant access.
          </p>
        </div>
      </div>
    );
  }

  const saveShowcase = async (e) => {
    e.preventDefault();
    if (!prompt.trim() || !guess.trim() || !strokes.length) {
      toast.error("Add a prompt, a guess, and draw something first.");
      return;
    }
    if (hasProfanity(prompt) || hasProfanity(guess)) {
      toast.error("Please keep the prompt and guess clean - remove offensive words.");
      return;
    }
    setSaving(true);
    try {
      const created = await base44.entities.ShowcaseDoodle.create({
        prompt: prompt.trim(),
        guess: guess.trim(),
        strokes,
        ar: 4 / 3,
      });
      await base44.entities.Doodle.create({
        prompt: prompt.trim(),
        guess: guess.trim(),
        strokes,
        ar: 4 / 3,
        room_code: "SHOWCASE",
        player_name: user?.full_name || "Admin",
        turn: 0,
      }).catch(() => {});
      setItems((prev) => [created, ...prev]);
      setPrompt("");
      setGuess("");
      setStrokes([]);
      toast.success("Showcase doodle saved! It will play live on the home screen.");
    } catch (err) {
      toast.error(err.message || "Failed to save showcase doodle");
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async (id) => {
    try {
      await base44.entities.ShowcaseDoodle.deleteMany({ id });
      setItems((prev) => prev.filter((item) => item.id !== id));
      toast.success("Removed showcase doodle");
    } catch {
      toast.error("Failed to remove showcase doodle");
    }
  };

  const featureUserDoodle = async (d) => {
    const entered = window.prompt(
      `Final guess to show on the replay page for “${d.prompt || "A mystery doodle"}”:`,
      d.guess || "",
    );
    if (entered === null) return;
    const finalGuess = entered.trim() || d.prompt || "A mystery doodle";
    if (hasProfanity(finalGuess)) {
      toast.error("Please keep the guess clean - remove offensive words.");
      return;
    }
    try {
      const created = await base44.entities.ShowcaseDoodle.create({
        prompt: d.prompt || "A mystery doodle",
        guess: finalGuess,
        strokes: d.strokes || [],
        ar: d.ar || 4 / 3,
      });
      setItems((prev) => [created, ...prev]);
      toast.success("Featured user doodle on home screen!");
    } catch {
      toast.error("Failed to feature doodle");
    }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditPrompt(item.prompt || "");
    setEditGuess(item.guess || "");
  };

  const saveEdit = async (item) => {
    if (!editPrompt.trim()) {
      toast.error("Add a prompt first.");
      return;
    }
    if (hasProfanity(editPrompt) || hasProfanity(editGuess)) {
      toast.error("Please keep the prompt and guess clean - remove offensive words.");
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await base44.entities.ShowcaseDoodle.update(item.id, {
        prompt: editPrompt.trim(),
        guess: editGuess.trim(),
      });
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, ...updated } : it)));
      // Keep the mirror user-doodle record in sync so its replay page shows the same text.
      const mirrors = await base44.entities.Doodle.filter(
        { room_code: "SHOWCASE", prompt: item.prompt },
        { orderBy: "-created_date", limit: 10 },
      ).catch(() => ({ items: [] }));
      const mirrorItems = Array.isArray(mirrors) ? mirrors : mirrors?.items || [];
      await Promise.all(
        mirrorItems.map((m) =>
          base44.entities.Doodle.update(m.id, {
            prompt: editPrompt.trim(),
            guess: editGuess.trim(),
          }).catch(() => {}),
        ),
      );
      setEditingId("");
      toast.success("Showcase details updated.");
    } catch {
      toast.error("Failed to update showcase doodle");
    } finally {
      setSavingEdit(false);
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

        <h1 className="mt-4 font-display text-2xl font-bold text-ink">Home Showcase Doodles</h1>
        <p className="mt-1 text-sm text-ink/55">
          Draw a doodle live, set its original prompt and funny final guess, and it will play sped-up on the home screen.
        </p>

        <form onSubmit={saveShowcase} className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-3 rounded-2xl border border-ink/10 bg-white p-4">
            <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-ink/10 bg-[#FAFAFF]">
              <DoodleCanvas strokes={strokes} onChange={setStrokes} color={color} size={size} />
            </div>
            <DrawToolbar
              color={color}
              onColor={setColor}
              size={size}
              onSize={setSize}
              onUndo={() => setStrokes((s) => s.slice(0, -1))}
              onClear={() => setStrokes([])}
              canUndo={strokes.length > 0}
            />
          </div>

          <div className="space-y-4 rounded-2xl border border-ink/10 bg-white p-5">
            <div className="space-y-1.5">
              <Label htmlFor="showcase-prompt">Round 1 · The Prompt</Label>
              <Input
                id="showcase-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="A cat wearing a party hat"
                maxLength={80}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="showcase-guess">Round 3 · The Guess</Label>
              <Input
                id="showcase-guess"
                value={guess}
                onChange={(e) => setGuess(e.target.value)}
                placeholder="A cat that sat on a bee"
                maxLength={80}
                required
              />
            </div>
            <Button type="submit" disabled={saving} className="w-full rounded-full">
              <Plus className="mr-1.5 h-4 w-4" /> {saving ? "Saving…" : "Publish to Home Screen"}
            </Button>
          </div>
        </form>

        <h2 className="mt-10 font-display text-lg font-semibold text-ink">Published Showcase Doodles</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-2xl border border-ink/10 bg-white p-3">
              <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-ink/10 bg-[#FAFAFF]">
                <StrokeBoard strokes={item.strokes || []} ar={item.ar || 4 / 3} />
              </div>
              {editingId === item.id ? (
                <div className="mt-2.5 space-y-2">
                  <div className="space-y-1">
                    <Label htmlFor={`edit-prompt-${item.id}`}>Prompt</Label>
                    <Input
                      id={`edit-prompt-${item.id}`}
                      value={editPrompt}
                      onChange={(e) => setEditPrompt(e.target.value)}
                      maxLength={80}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`edit-guess-${item.id}`}>Guess</Label>
                    <Input
                      id={`edit-guess-${item.id}`}
                      value={editGuess}
                      onChange={(e) => setEditGuess(e.target.value)}
                      maxLength={80}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingEdit}
                      onClick={() => saveEdit(item)}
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
                <div className="mt-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">“{item.prompt}”</p>
                    <p className="truncate text-xs text-ink/55">→ “{item.guess}”</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="rounded-full p-1.5 text-ink/40 transition hover:bg-ink/10 hover:text-ink"
                      aria-label="Edit showcase doodle"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="rounded-full p-1.5 text-ink/40 transition hover:bg-berry/10 hover:text-berry"
                      aria-label="Delete showcase doodle"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <h2 className="mt-10 font-display text-lg font-semibold text-ink">Feature from User Doodles</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {userDoodles.map((d) => (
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
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => featureUserDoodle(d)}
                  className="h-7 shrink-0 rounded-full px-2.5 text-xs"
                >
                  <Star className="mr-1 h-3 w-3" /> Feature
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
