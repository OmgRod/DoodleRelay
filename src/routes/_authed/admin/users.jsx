import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { adminOverview, setUserPermission } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";
import { OWNER_EMAIL, can, isOwner } from "@/lib/permissions";
import AdminStats from "@/components/admin/AdminStats";
import PlayerRow from "@/components/admin/PlayerRow";
import RecentGames from "@/components/admin/RecentGames";

export const Route = createFileRoute("/_authed/admin/users")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin — Doodle Relay" }] }),
  loader: () => adminOverview(),
  component: AdminPage,
});

function AdminPage() {
  const data = Route.useLoaderData();
  const { user, refresh } = useAuth();
  const save = useServerFn(setUserPermission);
  const canManage = can(user, "manage_players");

  const onToggle = async (userId, permission, enabled) => {
    const result = await save({ data: { userId, permission, enabled } }).catch(() => null);
    if (!result) return { ok: false, message: "That didn't save. Try again." };
    if (result.ok && userId === user?.id) refresh?.();
    return result;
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

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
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
          Everything, all at once
        </h1>
        <p className="mt-2 text-sm text-ink/55">
          Every player, every game, and what the AI bots have cost you so far.
          {canManage
            ? " Tap a permission to give it to someone."
            : " You can look, but not change permissions."}
        </p>

        <div className="mt-6">
          <AdminStats stats={data.stats} />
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
              onToggle={onToggle}
            />
          ))}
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