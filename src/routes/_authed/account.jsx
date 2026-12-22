import { useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Download, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import TopNav from "@/components/TopNav";
import StatsGrid from "@/components/account/StatsGrid";
import DoodleTile from "@/components/account/DoodleTile";
import AccountSettings from "@/components/account/AccountSettings";
import { downloadDoodleSheet } from "@/lib/relay/exportDoodle";
import { can } from "@/lib/permissions";

const asItems = (page) => (Array.isArray(page) ? page : page?.items || []);

export const Route = createFileRoute("/_authed/account")({
  ssr: false,
  head: () => ({ meta: [{ title: "Your doodles — Doodle Relay" }] }),
  loader: async () => {
    const [doodles, games] = await Promise.all([
      base44.entities.Doodle.list("-created_date", 60),
      base44.entities.GameRecord.list("-created_date", 60),
    ]);
    return { doodles: asItems(doodles), games: asItems(games) };
  },
  component: AccountPage,
});

function AccountPage() {
  const { doodles, games } = Route.useLoaderData();
  const { user, logout } = useAuth();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const rounds = games.reduce((sum, game) => sum + (Number(game.rounds) || 0), 0);
  const lastPlayed = games[0]?.created_date
    ? new Date(games[0].created_date).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";

  const removeAll = async () => {
    if (!user) return;
    setBusy(true);
    await Promise.all([
      base44.entities.Doodle.deleteMany({ created_by_id: user.id }).catch(() => {}),
      base44.entities.GameRecord.deleteMany({ created_by_id: user.id }).catch(() => {}),
    ]);
    setBusy(false);
    setConfirming(false);
    await router.invalidate();
  };

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex items-center gap-2">
            {user?.id && (
              <Link
                to="/u/$id"
                params={{ id: user.id }}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
              >
                Public profile
              </Link>
            )}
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
          Your doodle drawer
        </h1>
        <p className="mt-2 text-sm text-ink/55">
          Everything you have drawn while signed in, and nothing else. Anonymous players and bots
          are never tracked.
        </p>

        <div className="mt-6">
          <StatsGrid
            items={[
              { label: "Games played", value: games.length },
              { label: "Rounds passed", value: rounds },
              { label: "Doodles drawn", value: doodles.length },
              { label: "Last played", value: lastPlayed },
            ]}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            onClick={() => downloadDoodleSheet(doodles)}
            disabled={!doodles.length}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Download all doodles
          </button>
          {confirming ? (
            <div className="flex items-center gap-2 rounded-full border border-berry/30 bg-berry/5 px-3 py-1.5">
              <span className="text-xs font-semibold text-ink">Delete all your data?</span>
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
              <Trash2 className="h-3.5 w-3.5" /> Delete my data
            </button>
          )}
        </div>

        <h2 className="mt-8 font-display text-lg font-semibold text-ink">Your doodles</h2>
        {doodles.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-ink/15 bg-white/60 px-5 py-10 text-center">
            <p className="font-display text-base font-semibold text-ink">Nothing in the drawer yet</p>
            <p className="mt-1 text-sm text-ink/50">
              Play a game while signed in and every doodle you draw lands here.
            </p>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {doodles.map((doodle) => (
              <DoodleTile key={doodle.id} doodle={doodle} />
            ))}
          </div>
        )}

        <AccountSettings />

        <footer className="mt-10 flex items-center justify-center gap-4 text-xs text-ink/45">
          <Link to="/terms" className="hover:text-ink hover:underline">Terms of Service</Link>
          <span>·</span>
          <Link to="/privacy" className="hover:text-ink hover:underline">Privacy Policy</Link>
        </footer>
      </div>
    </div>
  );
}