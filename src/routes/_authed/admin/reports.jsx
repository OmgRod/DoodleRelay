import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Ban, Check, Flag, Lock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { can, OWNER_EMAIL } from "@/lib/permissions";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authed/admin/reports")({
  ssr: false,
  head: () => ({ meta: [{ title: "Reports — Admin" }] }),
  component: AdminReportsPage,
});

function AdminReportsPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadReports = () => {
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    fetch("/api/base44/auth/admin-reports", {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((d) => {
        setReports(d.reports || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    loadReports();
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

  const runAction = async (payload, successMsg) => {
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    const res = await fetch("/api/base44/auth/admin-action", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      toast.success(successMsg);
      loadReports();
    } else {
      toast.error("Action failed");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 transition hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Admin Portal
        </Link>

        <h1 className="mt-4 font-display text-2xl font-bold text-ink">Moderation &amp; Reports</h1>
        <p className="mt-1 text-sm text-ink/55">Review user reports, take down doodles, or ban accounts.</p>

        {loading ? (
          <p className="mt-8 text-sm text-ink/55">Loading reports…</p>
        ) : reports.length === 0 ? (
          <p className="mt-8 text-sm text-ink/55">No reports yet.</p>
        ) : (
          <div className="mt-6 space-y-3">
            {reports.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ink/10 bg-white p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Flag className="h-3.5 w-3.5 text-berry" />
                    <span className="text-xs font-bold uppercase tracking-wider text-ink/60">
                      {r.targetType}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase ${
                        r.status === "open"
                          ? "bg-berry/10 text-berry"
                          : "bg-ink/10 text-ink/60"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink">“{r.reason}”</p>
                  <Link
                    to={r.targetType === "doodle" ? "/doodle/$id" : "/u/$id"}
                    params={{ id: r.targetId }}
                    className="mt-1 inline-block text-xs text-ocean hover:underline"
                  >
                    Inspect {r.targetType} ({r.targetId}) →
                  </Link>
                </div>

                {r.status === "open" && (
                  <div className="flex flex-wrap items-center gap-2">
                    {r.targetType === "doodle" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          runAction({ action: "delete_doodle", targetId: r.targetId }, "Doodle taken down")
                        }
                        className="h-8 rounded-full text-xs"
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" /> Take down
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          runAction({ action: "ban_user", targetId: r.targetId }, "User banned")
                        }
                        className="h-8 rounded-full text-xs"
                      >
                        <Ban className="mr-1 h-3.5 w-3.5" /> Ban user
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        runAction({ action: "dismiss_report", reportId: r.id }, "Report dismissed")
                      }
                      className="h-8 rounded-full text-xs"
                    >
                      <Check className="mr-1 h-3.5 w-3.5" /> Dismiss
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
