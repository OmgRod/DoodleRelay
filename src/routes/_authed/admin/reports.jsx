import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Ban, Check, ChevronLeft, ChevronRight, Clock, Flag, Lock, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can, OWNER_EMAIL } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StrokeBoard from "@/components/game/StrokeBoard";
import { adminReports, restoreDoodle, deleteArchived, archiveDoodle } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/admin/reports")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin Reports — Doodle Relay" }] }),
  component: AdminReportsPage,
});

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

function fmtLeft(expiresAt) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function AdminReportsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState("open");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");

  const listReports = useServerFn(adminReports);
  const restoreFn = useServerFn(restoreDoodle);
  const deleteFn = useServerFn(deleteArchived);
  const archiveFn = useServerFn(archiveDoodle);

  const load = async (qVal = query, pageNum = page, tabVal = tab) => {
    setLoading(true);
    setLoadError("");
    const result = await listReports({
      data: { q: qVal.trim() || undefined, page: pageNum, pageSize, tab: tabVal },
    }).catch((err) => {
      setLoadError(err?.message || "Failed to load reports.");
      return null;
    });
    setLoading(false);
    if (result?.ok) {
      setData(result);
      setPage(pageNum);
      setTab(tabVal);
    } else if (result && !result.ok) {
      setLoadError(result.message || "Failed to load reports.");
    }
  };

  useEffect(() => {
    if (!can(user, "admin_panel")) return;
    load("", 1, "open");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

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

  const archiveReport = async (r) => {
    setBusy(r.id);
    const result = await archiveFn({ data: { targetId: r.targetId, targetType: "doodle", reason: r.reason } }).catch(() => null);
    setBusy("");
    if (result?.ok) {
      toast.success("Doodle taken down — archived for 2 weeks");
      await load(query, page, tab);
    } else {
      toast.error(result?.message || "Action failed");
    }
  };

  const adminAction = async (r, payload, successMessage, reload = true) => {
    setBusy(r.id);
    try {
      const res = await fetch("/api/base44/auth/admin-action", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      setBusy("");
      if (res.ok) {
        toast.success(successMessage);
        if (reload) await load(query, page, tab);
      } else {
        toast.error(body.error || "Action failed");
      }
    } catch {
      setBusy("");
      toast.error("Action failed");
    }
  };

  const restoreReport = async (r) => {
    setBusy(r.id);
    const result = await restoreFn({ data: { reportId: r.id } }).catch(() => null);
    setBusy("");
    if (result?.ok) {
      toast.success("Content restored");
      await load(query, 1, "archived");
    } else {
      toast.error(result?.message || "Action failed");
    }
  };

  const deleteReport = async (r) => {
    if (!window.confirm("Permanently delete this report and the taken-down content? This can't be undone.")) return;
    setBusy(r.id);
    const result = await deleteFn({ data: { reportId: r.id } }).catch(() => null);
    setBusy("");
    if (result?.ok) {
      toast.success("Permanently deleted");
      await load(query, page, tab);
    } else {
      toast.error(result?.message || "Action failed");
    }
  };

  const reports = data?.reports || [];

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 transition hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Admin Portal
        </Link>

        <h1 className="mt-4 font-display text-2xl font-bold text-ink">Moderation &amp; Reports</h1>
        <p className="mt-1 text-sm text-ink/55">Review user reports, take down doodles, or restore archived content.</p>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => load(query, 1, "open")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === "open" ? "bg-ink text-paper" : "border border-ink/10 bg-white text-ink hover:bg-ink/5"
            }`}
          >
            <Flag className="h-3.5 w-3.5" /> Open reports
          </button>
          <button
            type="button"
            onClick={() => load(query, 1, "archived")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === "archived" ? "bg-berry text-paper" : "border border-ink/10 bg-white text-ink hover:bg-ink/5"
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> Archived ({data?.archivedCount ?? 0})
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-96">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && load(query, 1, tab)}
              placeholder="Search report reasons…"
              className="rounded-full pl-9"
            />
          </div>
          <Button type="button" size="sm" variant="outline" className="h-9 rounded-full px-4 text-xs" onClick={() => load(query, 1, tab)} disabled={loading}>
            Search
          </Button>
        </div>

        {loading ? (
          <p className="mt-8 text-sm text-ink/55">Loading reports…</p>
        ) : loadError ? (
          <p className="mt-8 text-sm text-berry">{loadError}</p>
        ) : !data ? (
          <p className="mt-8 text-sm text-ink/55">Failed to load reports.</p>
        ) : reports.length === 0 ? (
          <p className="mt-8 text-sm text-ink/55">{tab === "archived" ? "No archived reports." : "No open reports."}</p>
        ) : (
          <>
            <div className="mt-6 space-y-3">
              {reports.map((r) => (
                <div key={r.id} className="rounded-2xl border border-ink/10 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Flag className="h-3.5 w-3.5 text-berry" />
                      <span className="text-xs font-bold uppercase tracking-wider text-ink/60">{r.targetType}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase ${
                          r.status === "open" ? "bg-berry/10 text-berry" : "bg-ink/10 text-ink/60"
                        }`}
                      >
                        {r.status}
                      </span>
                      {r.action === "takedown" && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-berry/50 bg-berry/10 px-2.5 py-1 text-[0.6rem] font-bold uppercase text-berry">
                          <Clock className="h-3 w-3" /> Taken down
                        </span>
                      )}
                    </div>
                    <span className="text-[0.65rem] text-ink/40">
                      {r.created_at ? new Date(r.created_at).toISOString().slice(0, 16).replace("T", " ") + " UTC" : ""}
                    </span>
                  </div>

                  <p className="mt-2 text-sm font-medium text-ink">“{r.reason}”</p>
                  <Link
                    to={r.targetType === "doodle" ? "/doodle/$id" : "/u/$id"}
                    params={{ id: r.targetId }}
                    className="mt-1 inline-block text-xs font-medium text-ocean hover:underline"
                  >
                    Inspect {r.targetType} ({r.targetId}) →
                  </Link>

                  {tab === "archived" && r.snapshot && r.snapshot.strokes && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-ink/5 pt-3">
                      <div className="relative aspect-[4/3] h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-ink/10 bg-[#FAFAFF]">
                        <StrokeBoard strokes={r.snapshot.strokes} ar={r.snapshot.ar || 4 / 3} />
                      </div>
                      <div className="min-w-0 flex-1 text-xs leading-relaxed text-ink/55">
                        <div className="truncate font-semibold text-ink">{r.snapshot.prompt || "Untitled"}</div>
                        <div className="truncate">by {r.snapshot.player_name || "Player"}</div>
                        <div className="mt-0.5">
                          {fmtLeft(r.expires_at) ? (
                            fmtLeft(r.expires_at) === "expired" ? (
                              <span className="font-medium text-berry">Archive expired</span>
                            ) : (
                              <>Expires in {fmtLeft(r.expires_at)}</>
                            )
                          ) : (
                            "No expiry"
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-3">
                    {tab === "open" && (
                      <>
                        {r.targetType === "doodle" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={busy === r.id}
                            onClick={() => archiveReport(r)}
                            className="h-8 rounded-full text-xs"
                          >
                            <Trash2 className="mr-1 h-3.5 w-3.5" /> Take down
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={busy === r.id}
                            onClick={() => adminAction(r, { action: "ban_user", targetId: r.targetId }, "User banned")}
                            className="h-8 rounded-full text-xs"
                          >
                            <Ban className="mr-1 h-3.5 w-3.5" /> Ban user
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy === r.id}
                          onClick={() => adminAction(r, { action: "dismiss_report", reportId: r.id }, "Report dismissed")}
                          className="h-8 rounded-full text-xs"
                        >
                          <Check className="mr-1 h-3.5 w-3.5" /> Dismiss
                        </Button>
                      </>
                    )}
                    {tab === "archived" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy === r.id}
                          onClick={() => restoreReport(r)}
                          className="h-8 rounded-full text-xs"
                        >
                          <RefreshCw className="mr-1 h-3.5 w-3.5" /> Restore
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busy === r.id}
                          onClick={() => deleteReport(r)}
                          className="h-8 rounded-full text-xs"
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete forever
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1 || loading}
                onClick={() => load(query, page - 1, tab)}
                className="h-8 rounded-full px-3 text-xs disabled:opacity-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </Button>
              <span className="text-xs text-ink/50">
                Page {page} · {data.total || 0} report{data.total === 1 ? "" : "s"}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!data?.hasMore || loading}
                onClick={() => load(query, page + 1, tab)}
                className="h-8 rounded-full px-3 text-xs disabled:opacity-50"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
