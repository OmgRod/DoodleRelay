import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Heart, LogOut, ShieldCheck, Trash2, User, Settings } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import TopNav from "@/components/TopNav";
import StatsGrid from "@/components/account/StatsGrid";
import DoodleTile from "@/components/account/DoodleTile";
import StrokeBoard from "@/components/game/StrokeBoard";
import AccountSettings from "@/components/account/AccountSettings";
import { downloadDoodleSheet } from "@/lib/relay/exportDoodle";
import { can } from "@/lib/permissions";
import { listMyDoodles, listMyLikedDoodles, deleteMyAccount } from "@/lib/server-fns";
import { toast } from "sonner";

const asItems = (page) => (Array.isArray(page) ? page : page?.items || []);

export const Route = createFileRoute("/_authed/account")({
  ssr: false,
  head: () => ({ meta: [{ title: "Your Account — Doodle Relay" }] }),
  loader: async () => {
    const result = await listMyDoodles({ data: { page: 1, pageSize: 24 } });
    const [games, likedResult] = await Promise.all([
      base44.entities.GameRecord.list("-created_date", 60),
      listMyLikedDoodles({ data: {} }).catch(() => ({ doodles: [] })),
    ]);
    return {
      liked: likedResult.doodles || [],
      doodles: result.doodles,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      hasMore: result.hasMore,
      games: asItems(games),
    };
  },
  component: AccountPage,
});

function AccountPage() {
  const initial = Route.useLoaderData();
  const { user, logout } = useAuth();
  const [tab, setTab] = useState("settings");
  const [doodles, setDoodles] = useState(initial.doodles);
  const [total, setTotal] = useState(initial.total);
  const [page, setPageState] = useState(initial.page);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loadingPage, setLoadingPage] = useState(false);
  const pageSize = initial.pageSize || 24;
  const games = initial.games;
  const liked = initial.liked || [];
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const listDoodlesFn = useServerFn(listMyDoodles);
  const deleteAccountFn = useServerFn(deleteMyAccount);

  const rounds = games.reduce((sum, game) => sum + (Number(game.rounds) || 0), 0);
  const lastPlayed = games[0]?.created_date
    ? new Date(games[0].created_date).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";

  const totalCount = Number(total || 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalCount);

  const fetchDoodles = async (nextPage) => {
    setLoadingPage(true);
    let result = await listDoodlesFn({ data: { page: nextPage, pageSize } }).catch(() => null);
    if (result && result.doodles.length === 0 && result.page > 1) {
      const prev = await listDoodlesFn({ data: { page: result.page - 1, pageSize } }).catch(() => null);
      if (prev) result = prev;
    }
    setLoadingPage(false);
    if (!result) return;
    setDoodles(result.doodles);
    setTotal(result.total);
    setPageState(result.page);
    setHasMore(result.hasMore);
  };

  const setPage = (next) => {
    if (loadingPage) return;
    const clamped = Math.min(totalPages, Math.max(1, next));
    if (clamped === page) return;
    fetchDoodles(clamped);
  };

  const removeAll = async () => {
    if (!user) return;
    setBusy(true);
    await Promise.all([
      base44.entities.Doodle.deleteMany({ created_by_id: user.id }).catch(() => {}),
      base44.entities.GameRecord.deleteMany({ created_by_id: user.id }).catch(() => {}),
    ]);
    setBusy(false);
    setConfirming(false);
    await fetchDoodles(1);
  };

  const deleteAccount = async () => {
    if (
      !window.confirm(
        "Delete your account? This removes your doodles, games, and profile, and can't be undone."
      )
    ) {
      return;
    }
    setDeletingAccount(true);
    const result = await deleteAccountFn({ data: {} }).catch(() => null);
    setDeletingAccount(false);
    if (result?.ok) {
      await logout();
      window.location.replace("/");
    } else {
      toast.error("Couldn't delete your account. Try again.");
    }
  };

  const goToTab = (next) => {
    setTab(next);
  };

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {can(user, "admin_panel") && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-paper transition hover:bg-ink/90"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Admin
              </Link>
            )}
            <button
              onClick={async () => {
                await logout();
                window.location.replace("/");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>

        <h1 className="mt-6 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Your account
        </h1>

        <div className="mt-6 flex flex-wrap gap-2 border-b border-ink/10 pb-2">
          <button
            onClick={() => goToTab("settings")}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              tab === "settings"
                ? "border-ink bg-ink text-paper"
                : "border-transparent text-ink/60 hover:bg-ink/5"
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> Account settings
          </button>
          <button
            onClick={() => goToTab("doodles")}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              tab === "doodles"
                ? "border-ink bg-ink text-paper"
                : "border-transparent text-ink/60 hover:bg-ink/5"
            }`}
          >
            <User className="h-3.5 w-3.5" /> Your doodles
          </button>
          <button
            onClick={() => goToTab("liked")}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              tab === "liked"
                ? "border-ink bg-ink text-paper"
                : "border-transparent text-ink/60 hover:bg-ink/5"
            }`}
          >
            <Heart className="h-3.5 w-3.5" /> Liked doodles
          </button>
        </div>

        {tab === "settings" && <AccountSettings />}

        {tab === "doodles" && (
          <>
            <p className="mt-2 text-sm text-ink/55">
              Everything you have drawn while signed in, and nothing else.
            </p>

            <div className="mt-6">
              <StatsGrid
                items={[
                  { label: "Games played", value: games.length },
                  { label: "Rounds passed", value: rounds },
                  { label: "Doodles drawn", value: totalCount },
                  { label: "Last played", value: lastPlayed },
                ]}
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <button
                onClick={() => downloadDoodleSheet(doodles)}
                disabled={!doodles.length}
                className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" /> Download all doodles
              </button>
              {confirming ? (
                <div className="flex items-center gap-2 rounded-full border border-berry/30 bg-berry/5 px-3 py-1.5">
                  <span className="text-xs font-semibold text-ink">Delete all your doodles?</span>
                  <button
                    onClick={removeAll}
                    disabled={busy}
                    className="rounded-full bg-berry px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {busy ? "Deleting…" : "Yes, delete"}
                  </button>
                  <button
                    onClick={() => setConfirming(false)}
                    className="text-xs font-semibold text-ink/50 hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirming(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-semibold text-ink/60 transition hover:border-berry/40 hover:text-berry"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete my doodles
                </button>
              )}
            </div>

            <h2 className="mt-8 font-display text-lg font-semibold text-ink">Your doodles</h2>
            <p className="mt-1 text-xs text-ink/50">
              Every doodle stays saved. Choose Public, Unlisted, or Private on each card.
            </p>
            {doodles.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-ink/15 bg-white/60 px-5 py-10 text-center">
                <p className="font-display text-base font-semibold text-ink">Nothing in the drawer yet</p>
                <p className="mt-1 text-sm text-ink/50">
                  Play a game while signed in and every doodle you draw lands here.
                </p>
              </div>
            ) : (
              <div className={`mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 ${loadingPage ? "opacity-60" : ""}`}>
                {doodles.map((doodle) => (
                  <DoodleTile key={doodle.id} doodle={doodle} onDeleted={() => fetchDoodles(page)} />
                ))}
              </div>
            )}

            <div className="mt-8 flex items-center justify-between gap-4">
              <p className="text-sm text-ink/50">
                Showing {from} to {to} of {totalCount} doodles
              </p>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(page - 1)}
                  disabled={page <= 1 || loadingPage}
                  className="h-8 rounded-l-none px-3 text-xs disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="px-2 text-xs text-ink/50">
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => setPage(page + 1)}
                  disabled={!hasMore || page >= totalPages || loadingPage}
                  className="h-8 rounded-r-none px-3 text-xs disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "liked" && (
          <div className="mt-6">
            <p className="text-sm text-ink/55">Doodles you liked. This list is only visible to you.</p>
            {liked.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-ink/15 bg-white/60 px-5 py-10 text-center">
                <p className="font-display text-base font-semibold text-ink">No liked doodles yet</p>
                <p className="mt-1 text-sm text-ink/50">Tap the heart on a doodle to save it here.</p>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {liked.map((doodle) => (
                  <div key={doodle.id} className="overflow-hidden rounded-2xl border border-ink/10 bg-white">
                    <Link to="/doodle/$id" params={{ id: doodle.id }} className="block">
                      <div className="relative aspect-[4/3] bg-[#FAFAFF]">
                        <StrokeBoard strokes={doodle.strokes} ar={doodle.ar} />
                      </div>
                    </Link>
                    <div className="p-2.5">
                      <p className="truncate font-display text-sm font-semibold text-ink">
                        {doodle.prompt || "Untitled"}
                      </p>
                      <p className="truncate text-[0.65rem] text-ink/40">
                        {doodle.player_name ? `by ${doodle.player_name}` : "Doodle Relay"}
                        {doodle.created_date
                          ? ` · ${new Date(doodle.created_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                          : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "doodles" && (
          <div className="mt-10 rounded-2xl border border-berry/50 bg-berry/10 p-5">
            <h3 className="font-semibold text-ink">Delete your account</h3>
            <p className="mt-1 text-sm text-ink/60">
              This permanently removes your profile, doodles, and game history and signs you out.
            </p>
            <button
              onClick={deleteAccount}
              disabled={deletingAccount}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-berry/50 bg-white px-4 py-2 text-xs font-semibold text-berry transition hover:bg-berry hover:text-white disabled:opacity-50"
            >
              {deletingAccount ? (
                "Deleting…"
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" /> Delete my account
                </>
              )}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
