import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Trash2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import StatsGrid from "@/components/account/StatsGrid";
import DoodleTile from "@/components/account/DoodleTile";
import { downloadDoodleSheet } from "@/lib/relay/exportDoodle";
import { listMyDoodles } from "@/lib/server-fns";

const asItems = (page) => (Array.isArray(page) ? page : page?.items || []);

export const Route = createFileRoute("/_authed/account/doodles")({
  ssr: false,
  head: () => ({ meta: [{ title: "Your Doodles — Doodle Relay" }] }),
  loader: async () => {
    const result = await listMyDoodles({ data: { page: 1, pageSize: 24 } });
    const games = asItems(await base44.entities.GameRecord.list("-created_date", 60));
    return {
      doodles: result.doodles,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      hasMore: result.hasMore,
      games,
    };
  },
  component: DoodlesPage,
});

function DoodlesPage() {
  const initial = Route.useLoaderData();
  const { user } = useAuth();
  const [doodles, setDoodles] = useState(initial.doodles);
  const [total, setTotal] = useState(initial.total);
  const [page, setPageState] = useState(initial.page);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loadingPage, setLoadingPage] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const pageSize = initial.pageSize || 24;
  const games = initial.games;
  const listDoodlesFn = useServerFn(listMyDoodles);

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

  return (
    <div className="mt-6">
      <p className="text-sm text-ink/55">Everything you have drawn while signed in, and nothing else.</p>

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
    </div>
  );
}
