import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Brain, Lock, Play, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";
import { adminAiPreview, adminAiRetrain, adminAiStatus } from "@/lib/server-fns";
import StrokeBoard from "@/components/game/StrokeBoard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authed/admin/ai")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin AI Model - Doodle Relay" }] }),
  component: AdminAiPage,
});

function formatWhen(value) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC";
}

function formatLoss(value) {
  if (value === null || value === undefined) return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(4);
}

function AdminAiPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [retrainMessage, setRetrainMessage] = useState("");
  const [prompt, setPrompt] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [preview, setPreview] = useState(null);

  const statusFn = useServerFn(adminAiStatus);
  const retrainFn = useServerFn(adminAiRetrain);
  const previewFn = useServerFn(adminAiPreview);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    const result = await statusFn({}).catch(() => null);
    setStatus(result || { ok: false, message: "Could not read AI server status." });
    setStatusLoading(false);
  }, [statusFn]);

  useEffect(() => {
    if (!can(user, "admin_panel")) return;
    loadStatus();
  }, [user, loadStatus]);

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

  const retrain = async () => {
    setRetraining(true);
    setRetrainMessage("");
    const result = await retrainFn({}).catch(() => null);
    setRetraining(false);
    if (result?.ok) {
      const stats = result.stats || {};
      setRetrainMessage(
        `Model rebuilt. Pairs: ${stats.pairs ?? "—"}, accuracy: ${stats.accuracy ?? "—"}, loss: ${formatLoss(stats.loss)}.`,
      );
      toast.success("AI model retrained.");
      await loadStatus();
    } else {
      const message = result?.message || "Retrain failed.";
      setRetrainMessage(message);
      toast.error(message);
    }
  };

  const previewDraw = async (e) => {
    e.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      toast.error("Type a prompt first.");
      return;
    }
    setDrawing(true);
    const result = await previewFn({ data: { prompt: cleanPrompt } }).catch(() => null);
    setDrawing(false);
    if (result?.ok) {
      setPreview(result);
    } else {
      toast.error(result?.message || "Could not draw that prompt.");
    }
  };

  const model = status?.model || {};
  const trained = Boolean(model.trained);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 transition hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" /> Admin Portal
          </Link>
          <Link
            to="/admin/train"
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:text-ink"
          >
            <Brain className="h-3.5 w-3.5" /> Training doodles
          </Link>
        </div>

        <div className="mt-4">
          <h1 className="font-display text-2xl font-bold text-ink">AI Model</h1>
          <p className="mt-1 text-sm text-ink/55">
            Check the model, retrain it from the database now, and test a prompt.
          </p>
        </div>

        <section className="mt-6 rounded-2xl border border-ink/10 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-ink">Model status</h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={loadStatus}
              disabled={statusLoading}
              className="rounded-full"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${statusLoading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>

          {statusLoading && !status ? (
            <p className="mt-3 text-sm text-ink/55">Loading AI server status…</p>
          ) : !status?.ok ? (
            <p className="mt-3 text-sm text-berry">{status?.message || "AI server is not reachable."}</p>
          ) : (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-ink/10 bg-background p-3">
                  <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-ink/45">Trained</p>
                  <p className="mt-1 text-sm font-semibold text-ink">{trained ? "Yes" : "No"}</p>
                  <p className="text-xs text-ink/50">{formatWhen(model.trained_at)}</p>
                </div>
                <div className="rounded-xl border border-ink/10 bg-background p-3">
                  <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-ink/45">Pairs</p>
                  <p className="mt-1 text-sm font-semibold text-ink">{model.pairs ?? 0}</p>
                  <p className="text-xs text-ink/50">{model.steps ?? 0} steps</p>
                </div>
                <div className="rounded-xl border border-ink/10 bg-background p-3">
                  <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-ink/45">Top-1 accuracy</p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {model.accuracy !== undefined && model.accuracy !== null ? `${Math.round(model.accuracy * 100)}%` : "—"}
                  </p>
                  <p className="text-xs text-ink/50">Positive similarity: {model.positive_similarity ?? "—"}</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-ink/55">
                Average loss: {formatLoss(model.loss)} · Cached drawings: {status.cachedEntries} · Indexed tokens:{" "}
                {status.indexedTokens}
              </p>
            </>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-ink/10 pt-4">
            <Button type="button" onClick={retrain} disabled={retraining} className="rounded-full">
              <RefreshCw className={`mr-1.5 h-4 w-4 ${retraining ? "animate-spin" : ""}`} />
              {retraining ? "Retraining…" : "Retrain AI now"}
            </Button>
            <p className="text-xs text-ink/55">
              Rebuilds the model from public doodles and admin training doodles. The server stays up.
              Training can take about 40 seconds.
            </p>
          </div>
          {retrainMessage && <p className="mt-3 text-sm text-ink/70">{retrainMessage}</p>}
        </section>

        <section className="mt-6 rounded-2xl border border-ink/10 bg-white p-5">
          <h2 className="font-display text-lg font-semibold text-ink">Test a prompt</h2>
          <p className="mt-1 text-sm text-ink/55">Enter any prompt to see what the AI draws for it right now.</p>
          <form onSubmit={previewDraw} className="mt-4 flex flex-wrap items-end gap-2">
            <div className="min-w-[220px] flex-1 space-y-1.5">
              <Label htmlFor="ai-preview-prompt">Prompt</Label>
              <Input
                id="ai-preview-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="A shark wearing sunglasses, in slow motion"
                maxLength={80}
              />
            </div>
            <Button type="submit" disabled={drawing} className="rounded-full">
              <Play className="mr-1.5 h-4 w-4" /> {drawing ? "Drawing…" : "Draw with AI"}
            </Button>
          </form>

          {preview && (
            <div className="mt-5">
              <div className="relative aspect-[4/3] w-full max-w-xl overflow-hidden rounded-xl border border-ink/10 bg-[#FAFAFF]">
                <StrokeBoard strokes={preview.strokes || []} ar={preview.ar || 4 / 3} />
              </div>
              <p className="mt-2 text-xs text-ink/55">
                “{preview.prompt}” · mode: {preview.mode} · source: {preview.source}
                {preview.strokes?.length ? "" : " · no strokes returned"}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
