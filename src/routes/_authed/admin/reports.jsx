import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Ban, Check, ChevronLeft, ChevronRight, Flag, Lock, Trash2, RefreshCw, Clock } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can, OWNER_EMAIL } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import StrokeBoard from "@/components/game/StrokeBoard";
import { adminReports, restoreDoodle, deleteArchived, archiveDoodle } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/admin/reports")({
  ssr: false,
  head: () => ({ meta: [{ title: "Reports — Admin" }] }),
  component: AdminReportsPage,
});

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
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");

  const listReports = useServerFn(adminReports);
  const restoreFn = useServerFn(restoreDoodle);
  const deleteFn = useServerFn(deleteArchived);
  const archiveFn = useServerFn(archiveDoodle);

  const load = async (qVal = query, pageNum = page, tabVal = tab) => {
    setLoading(true);
    const result = await listReports({ data: { q: qVal || undefined, page: pageNum, pageSize, tab: tabVal } }).catch(() => null);
    setLoading(false);
    if (result?.ok) {
      setData(result);
      setPage(pageNum);
      setTab(tabVal);
      if (qVal !== query) setQuery(qVal);
    }
  };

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

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            onClick={() => load(query || undefined, 1, "open")}
            className={`px-4 py-1.5 rounded-full text-sm font-semibold transition ${tab === "open" ? "bg-ink text-paper" : "bg-white border border-ink/10 text-ink hover:bg-ink/5"}`}
          >
            Open reports
          </button>
          <button
            onClick={() => load(query || undefined, 1, "archived")}
            className={`px-4 py-1.5 rounded-full text-sm font-semibold transition ${tab === "archived" ? "bg-berry text-paper" : "bg-white border border-ink/10 text-ink hover:bg-ink/5"}`}
          >
            <Clock className="h-3.5 w-3.5 mr-1.5" /> Archived ({data?.reports?.filter((r) => r.action === "takedown").length || 0})
          </button>
        </div>

        <div className="mt-4 relative w-full sm:w-96">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load(query, 1, tab)}
            placeholder="Search report reasons…"
            className="w-full pl-9 pr-8 rounded-full border border-ink/10 bg-white py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-ink"
          />
        </div>

        {loading ? (
          <p className="mt-8 text-sm text-ink/55">Loading reports…</p>
        ) : !data ? (
          <p className="mt-8 text-sm text-ink/55">Failed to load reports.</p>
        ) : tab === "open" && data.reports.length === 0 ? (
          <p className="mt-8 text-sm text-ink/55">No open reports.</p>
        ) : tab === "archived" && data.reports.length === 0 ? (
          <p className="mt-8 text-sm text-ink/55">No archived reports.</p>
        ) : (
          <>
          <div className="mt-6 space-y-3">
            {data.reports.map((r) => (
              <div key={r.id} className="rounded-2xl border border-ink/10 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2">
                    <Flag className="h-3.5 w-3.5 text-berry" />
                    <span className="text-xs font-bold uppercase tracking-wider text-ink/60">{r.targetType}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase ${
                        r.status === "open" ? "bg-berry/10 text-berry" : "bg-ink/10 text-ink/60"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  {r.action === "takedown" && (
                    <span className="flex items-center gap-1 rounded-full border border-berry/50 bg-berry/10 px-2.5 py-1 text-[0.6rem] font-bold text-berry">
                      <Clock className="h-3 w-3" /> Taken down
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm font-medium text-ink">“{r.reason}”</p>
                <Link
                  to={r.targetType === "doodle" ? "/doodle/$id" : "/u/$id"}
                  params={{ id: r.targetId }}
                  className="mt-1 inline-block text-xs text-ocean hover:underline"
                >
                  Inspect {r.targetType} ({r.targetId}) →
                </Link>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {r.status === "open" && (
                    <>
                      {r.targetType === "doodle" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busy === r.id}
                          onClick={async () => {
                            setBusy(r.id);
                            const result = await archiveFn({ data: { targetId: r.targetId, targetType: "doodle", reason: r.reason } }).catch(() => null);
                            setBusy("");
                            if (result?.ok) { toast.success("Doodle taken down — archived for 2 weeks"); load(); }
                            else toast.error("Action failed");
                          }}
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
                          onClick={async () => {
                            setBusy(r.id);
                            const res = await fetch("/api/base44/auth/admin-action", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "ban_user", targetId: r.targetId }),
                            });
                            setBusy("");
                            if (res.ok) { toast.success("User banned"); load(); }
                            else toast.error("Action failed");
                          }}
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
                        onClick={async () => {
                          setBusy(r.id);
                          const res = await fetch("/api/base44/auth/admin-action", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "dismiss_report", reportId: r.id }),
                          });
                          setBusy("");
                          if (res.ok) { toast.success("Report dismissed"); load(); }
                          else toast.error("Action failed");
                        }}
                        className="h-8 rounded-full text-xs"
                      >
                        <Check className="mr-1 h-3.5 w-3.5" /> Dismiss
                      </Button>
                    </>
                  )}
                  {tab === "archived" && (
                    <>
                      {r.snapshot && (
                        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-ink/5">
                          <div className="relative aspect-[4/3] w-24 h-18 overflow-hidden rounded-lg border border-ink/10 bg-[#FAFAFF]">
                            <StrokeBoard strokes={r.snapshot.strokes} ar={r.snapshot.ar || 4 / 3} />
                          </div>
                          <div className="min-w-0 flex-1 text-[0.6rem] leading-tight text-ink/50">
                            <div className="font-semibold text-ink truncate">{r.snapshot.prompt || "Untitled"}</div>
                            <div className="truncate">by {r.snapshot.player_name || "Player"}</div>
                            <div className="mt-0.5">
                              Expires{fmtLeft(r.expires_at) ? ` in ${fmtLeft(r.expires_at)}` : ""}
                              {r.expires_at && new Date(r.expires_at).getTime() <= Date.now() && <span className="text-berry"> — expired</span>}
                            </div>
                          </div>
                        </div>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy === r.id}
                        onClick={async () => {
                          setBusy(r.id);
                          const result = await restoreFn({ data: { reportId: r.id } }).catch(() => null);
                          setBusy("");
                          if (result?.ok) { toast.success("Content restored"); load(); }
                          else toast.error("Action failed");
                        }}
                        className="h-8 rounded-full text-xs"
                      >
                        <RefreshCw className="mr-1 h-3.5 w-3.5" /> Restore
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busy === r.id}
                        onClick={async () => {
                          if (!window.confirm("Permanently delete this report and the taken-down content? This can't be undone.")) return;
                          setBusy(r.id);
                          const result = await deleteFn({ data: { reportId: r.id } }).catch(() => null);
                          setBusy("");
                          if (result?.ok) { toast.success("Permanently deleted"); load(); }
                          else toast.error("Action failed");
                        }}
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
              disabled={page <= 1 || loading}
              onClick={() => load(query, page - 1, tab)}
              className="h-8 rounded-l-none px-3 text-xs disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Previous
            </Button>
            <span className="text-xs text-ink/50">Page {page}</span>
            <Button
              type="button"
              size="sm"
              disabled={!data?.hasMore || loading}
              onClick={() => load(query, page + 1, tab)}
              className="h-8 rounded-r-none px-3 text-xs disabled:opacity-50"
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

function SearchIcon() {
  return <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;
}
