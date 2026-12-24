import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Lock, Save, Sparkles, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";
import { PROMPT_PACKS } from "@/lib/progression";
import { PROMPT_PACK_BANKS, generateSuggestion } from "@/lib/relay/prompts";
import { hasProfanity } from "@/lib/profanity";
import {
  deleteTrainingDoodle,
  listTrainingDoodles,
  saveTrainingDoodle,
} from "@/lib/server-fns";
import DoodleCanvas from "@/components/game/DoodleCanvas";
import DrawToolbar from "@/components/game/DrawToolbar";
import StrokeBoard from "@/components/game/StrokeBoard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authed/admin/train")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin AI Training - Doodle Relay" }] }),
  component: AdminTrainPage,
});

function randomFromPack(packKey) {
  const banks = packKey === "all" ? Object.values(PROMPT_PACK_BANKS) : [PROMPT_PACK_BANKS[packKey]];
  const pool = (banks || []).flat().filter(Boolean);
  if (!pool.length) return generateSuggestion();
  return pool[Math.floor(Math.random() * pool.length)];
}

const MAX_STROKE_POINTS = 900;
const MAX_TRAINING_STROKES = 400;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Fit canvas strokes into the server's save limits: complex drawings are simplified, not rejected. */
function prepareStrokes(strokes) {
  const out = [];
  for (const stroke of strokes || []) {
    const raw = Array.isArray(stroke?.p) ? stroke.p : [];
    const pts = [];
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const x = Number(raw[i]);
      const y = Number(raw[i + 1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      pts.push([Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))]);
    }
    if (pts.length < 2) continue;
    let kept = pts;
    if (pts.length > MAX_STROKE_POINTS) {
      kept = [];
      const step = (pts.length - 1) / (MAX_STROKE_POINTS - 1);
      for (let i = 0; i < MAX_STROKE_POINTS; i += 1) {
        kept.push(pts[Math.round(i * step)]);
      }
    }
    const p = [];
    for (const [x, y] of kept) {
      p.push(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
    }
    const c = Math.max(0, Math.min(7, Math.round(Number(stroke?.c)) || 0));
    const s = Math.max(0, Math.min(2, Math.round(Number(stroke?.s)) || 0));
    const next = { c, s, p };
    if (typeof stroke?.hex === "string" && HEX_RE.test(stroke.hex)) next.hex = stroke.hex;
    out.push(next);
  }
  // Keep the newest strokes if there are too many.
  return out.length > MAX_TRAINING_STROKES ? out.slice(-MAX_TRAINING_STROKES) : out;
}

function AdminTrainPage() {
  const { user } = useAuth();
  const [prompt, setPrompt] = useState("");
  const [pack, setPack] = useState("all");
  const [strokes, setStrokes] = useState([]);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [busyId, setBusyId] = useState("");

  const saveFn = useServerFn(saveTrainingDoodle);
  const listFn = useServerFn(listTrainingDoodles);
  const deleteFn = useServerFn(deleteTrainingDoodle);

  useEffect(() => {
    if (!can(user, "admin_panel")) return;
    let cancelled = false;
    listFn({ data: { limit: 60 } })
      .then((res) => {
        if (!cancelled && res?.ok) setItems(res.items || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, listFn]);

  if (!can(user, "admin_panel")) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-berry/10">
            <Lock className="h-5 w-5 text-berry" />
          </span>
          <h1 className="mt-4 font-display text-xl font-semibold text-ink">Admins only</h1>
          <p className="mt-2 text-sm text-ink/55">Your account can't open the admin panel.</p>
        </div>
      </div>
    );
  }

  const rollPack = () => setPrompt(randomFromPack(pack));
  const rollGenerator = () => setPrompt(generateSuggestion());

  const save = async (e) => {
    e.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      toast.error("Add a prompt first.");
      return;
    }
    if (!strokes.length) {
      toast.error("Draw something first.");
      return;
    }
    if (hasProfanity(cleanPrompt)) {
      toast.error("Please keep the prompt clean - remove offensive words.");
      return;
    }
    const prepared = prepareStrokes(strokes);
    if (!prepared.length) {
      toast.error("Draw something first.");
      return;
    }
    setSaving(true);
    const result = await saveFn({
      data: { prompt: cleanPrompt, strokes: prepared, ar: 4 / 3 },
    }).catch(() => null);
    setSaving(false);
    if (result?.ok) {
      setItems((prev) => [result.item, ...prev].slice(0, 60));
      setPrompt("");
      setStrokes([]);
      toast.success("Training doodle saved. It stays private and is only used by the AI server.");
    } else {
      toast.error(result?.message || "Failed to save training doodle");
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this training doodle?")) return;
    setBusyId(id);
    const result = await deleteFn({ data: { doodleId: id } }).catch(() => null);
    setBusyId("");
    if (result?.ok) {
      setItems((prev) => prev.filter((item) => item.id !== id));
      toast.success("Training doodle deleted.");
    } else {
      toast.error(result?.message || "Failed to delete training doodle");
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">AI Training Doodles</h1>
            <p className="mt-1 text-sm text-ink/55">
              Draw doodles for the AI to learn from. They stay private: normal players can't see
              them anywhere. The AI server uses them with public doodles.
            </p>
          </div>
          <Link
            to="/admin/ai"
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:text-ink"
          >
            <Sparkles className="h-3.5 w-3.5" /> AI Model
          </Link>
        </div>

        <form onSubmit={save} className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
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
              <Label htmlFor="train-prompt">Prompt</Label>
              <Input
                id="train-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="A cat wearing a party hat"
                maxLength={80}
              />
              <p className="text-[0.65rem] text-ink/45">
                Type your own prompt, or pick one from the prompt packs and the generator.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="train-pack">Prompt pack</Label>
              <Select value={pack} onValueChange={setPack}>
                <SelectTrigger id="train-pack" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All packs</SelectItem>
                  {Object.entries(PROMPT_PACKS).map(([key, item]) => (
                    <SelectItem key={key} value={key}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={rollPack}
                className="rounded-full"
              >
                <Wand2 className="mr-1.5 h-3.5 w-3.5" /> Random from pack
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={rollGenerator}
                className="rounded-full"
              >
                <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Prompt generator
              </Button>
            </div>

            <Button type="submit" disabled={saving} className="w-full rounded-full">
              <Save className="mr-1.5 h-4 w-4" /> {saving ? "Saving…" : "Save training doodle"}
            </Button>
            <p className="text-[0.65rem] text-ink/45">
              After you add doodles here, open the AI Model page and press Retrain.
            </p>
          </div>
        </form>

        <h2 className="mt-10 font-display text-lg font-semibold text-ink">
          Saved training doodles ({items.length})
        </h2>
        <p className="mt-1 text-sm text-ink/55">
          These are private. They do not appear in Explore, profiles, or your account page.
        </p>
        {loading ? (
          <p className="mt-4 text-sm text-ink/55">Loading training doodles…</p>
        ) : items.length === 0 ? (
          <p className="mt-4 text-sm text-ink/55">No training doodles yet.</p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <div key={item.id} className="rounded-2xl border border-ink/10 bg-white p-3">
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-ink/10 bg-[#FAFAFF]">
                  <StrokeBoard strokes={item.strokes || []} ar={item.ar || 4 / 3} />
                </div>
                <div className="mt-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">“{item.prompt}”</p>
                    <p className="truncate text-xs text-ink/55">by {item.player_name || "Admin"}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === item.id}
                    onClick={() => remove(item.id)}
                    className="h-7 w-7 shrink-0 p-0 text-berry"
                    aria-label="Delete training doodle"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
