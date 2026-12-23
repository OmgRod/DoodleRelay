import { useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ShieldCheck, Trash2, Search, Lock, ChevronLeft, ChevronRight } from "lucide-react";
import { adminOverview, setUserRole, deleteUser } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";
import { OWNER_EMAIL, can, isAdmin, isOwner } from "@/lib/permissions";
import AdminStats from "@/components/admin/AdminStats";
import PlayerRow from "@/components/admin/PlayerRow";
import RecentGames from "@/components/admin/RecentGames";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authed/admin/users")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin Users — Doodle Relay" }] }),
  loader: ({ context }) => {
    let q = undefined, page = 1, pageSize = 50;
    try {
      const url = context.request?.url ? new URL(context.request.url) : null;
      if (url) {
        q = url.searchParams.get("q") || undefined;
        page = Number(url.searchParams.get("page")) || 1;
        pageSize = Number(url.searchParams.get("pageSize")) || 50;
      }
    } catch {
      // context.request unavailable in browser loaders; fall back to defaults
    }
    return adminOverview({ data: { q, page, pageSize } });
  },
  component: AdminPage,
});

function AdminPage() {
  const data = Route.useLoaderData();
  const { user } = useAuth();
  const router = useRouter();
  const setRole = useServerFn(setUserRole);
  const removeUser = useServerFn(deleteUser);
  const canManage = can(user, "manage_players") || isAdmin(user);

  const [query, setQuery] = useState(data?.q || "");
  const page = Number(data?.page) || 1;
  const pageSize = Number(data?.pageSize) || 50;
  const [busy, setBusy] = useState("");

  const searchFor = (qVal, pageNum, pageSizeVal) => {
    const search = { page: String(pageNum), pageSize: String(pageSizeVal) };
    if (qVal) search.q = qVal;
    router.navigate({ to: "/admin/users", search });
  };

  const onSearch = () => searchFor(query || undefined, 1, pageSize);

  const onPage = (next) => searchFor(query || undefined, next, pageSize);

  const onPageSize = (size) => searchFor(query || undefined, 1, size);

  const onToggleRole = async (targetId, role) => {
    setBusy(targetId);
    const result = await setRole({ data: { userId: targetId, role } }).catch(() => null);
    setBusy("");
    if (!result || !result.ok) return;
  };

  const onDeleteUser = async (targetId) => {
    if (!window.confirm("Delete this player and all of their doodles? This can't be undone.")) return;
    setBusy(targetId);
    const result = await removeUser({ data: { userId: targetId } }).catch(() => null);
    setBusy("");
    if (!result || !result.ok) return;
  };

  if (!data?.ok) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-berry/10">
            <Lock className="h-5 w-5 text-berry" />
          </span>
          <h1 className="mt-4 font-display text-xl font-semibold text-ink">Admins only</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink/55">
            Your account can't open the admin panel. Ask an admin to grant it, or email{" "}
            <a href={`mailto:${OWNER_EMAIL}`} className="font-semibold text-ink underline">
              {OWNER_EMAIL}
            </a>
            .
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to the game
          </Link>
        </div>
      </div>
    );
  }

  const me = {
    id: user?.id,
    email: user?.email,
    role: user?.role,
    permissions: user?.permissions || [],
    isOwner: isOwner(user),
  };

  const totalPages = Math.max(1, Math.ceil(Number(data.total || 0) / pageSize));
  const from = Math.min((page - 1) * pageSize + 1, Number(data.total || 0));
  const to = Math.min(page * pageSize, Number(data.total || 0));

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 transition hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" /> Doodle Relay
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-paper">
            <ShieldCheck className="h-3.5 w-3.5" /> Admin
          </span>
        </div>

        <h1 className="mt-6 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Players &amp; overview
        </h1>
        <p className="mt-2 text-sm text-ink/55">
          Search players, change roles, ban or remove accounts. {canManage
            ? "Tap a role to change it."
            : "You can look, but not change anything."}
        </p>

        <div className="mt-6">
          <AdminStats stats={data.stats} />
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-96">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onSearch()}
              placeholder="Search by name or email…"
              className="pl-9"
            />
            <Button
              type="button"
              size="sm"
              onClick={onSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 h-8 rounded-l-none px-3 text-xs"
            >
              Search
            </Button>
          </div>
          {canManage && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-ink/50">Per page</span>
              <Button size="sm" onClick={() => onPageSize(25)} className="h-8 w-8 p-0">
                25
              </Button>
              <Button size="sm" onClick={() => onPageSize(50)} className="h-8 w-8 p-0">
                50
              </Button>
              <Button size="sm" onClick={() => onPageSize(100)} className="h-8 w-8 p-0">
                100
              </Button>
            </div>
          )}
        </div>

        <h2 className="mt-8 font-display text-lg font-semibold text-ink">Players</h2>
        <div className="mt-3 space-y-2">
          {data.players.map((player, index) => (
            <PlayerRow
              key={player.id}
              player={player}
              me={me}
              canManage={canManage}
              index={index}
              busyId={busy}
            />
          ))}
        </div>
        {data.players.length === 0 && (
          <p className="mt-6 text-sm text-ink/50">No players found.</p>
        )}

        <div className="mt-8 flex items-center justify-between gap-4">
          <p className="text-sm text-ink/50">
            Showing {from} to {to} of {Number(data.total || 0)} players
          </p>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              disabled={page <= 1 || busy}
              onClick={() => onPage(page - 1)}
              className="h-8 rounded-l-none px-3 text-xs disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Previous
            </Button>
            <span className="px-2 text-xs text-ink/50">
              Page {page} of {totalPages}
            </span>
            <Button
              type="button"
              size="sm"
              disabled={page >= totalPages || busy}
              onClick={() => onPage(page + 1)}
              className="h-8 rounded-r-none px-3 text-xs disabled:opacity-50"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <RecentGames games={data.recentGames} />

        <div className="mt-6 rounded-2xl border border-sunny/50 bg-sunny/10 px-4 py-3">
          <p className="text-sm leading-relaxed text-ink/65">
            Admins can give permissions to anyone but themselves. Need one on your own account?
            Email{" "}
            <a href={`mailto:${OWNER_EMAIL}`} className="font-semibold text-ink underline">
              {OWNER_EMAIL}
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
