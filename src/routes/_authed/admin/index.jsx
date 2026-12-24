import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, Brain, Bug, Database, Flag, Lock, Palette, ShieldCheck, Sparkles, Users } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";

export const Route = createFileRoute("/_authed/admin/")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin Portal - Doodle Relay" }] }),
  component: AdminPortalPage,
});

function AdminPortalPage() {
  const { user } = useAuth();

  if (!can(user, "admin_panel")) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-berry/10">
            <Lock className="h-5 w-5 text-berry" />
          </span>
          <h1 className="mt-4 font-display text-xl font-semibold text-ink">Admins only</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink/55">
            Your account can't open the admin panel. Ask an admin to grant it.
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

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link
          to="/account/settings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 transition hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Account
        </Link>

        <div className="mt-6 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-paper">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">Admin Portal</h1>
            <p className="text-sm text-ink/55">Manage players, permissions, and home screen showcase doodles.</p>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <a
            href="/admin/stats"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-grape/15 text-grape">
              <BarChart3 className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              Analytics &amp; Stats
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Open the Umami dashboard. Main-site admins only; Umami asks for its own admin login too.
            </p>
          </a>

          <a
            href="/admin/db"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-berry/10 text-berry">
              <Database className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              Database (Prisma Studio)
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Browse and edit database rows. Extra protected: admin session plus the separate database login.
            </p>
          </a>

          <Link
            to="/admin/users"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-ocean/10 text-ocean">
              <Users className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              Players &amp; Overview
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              View game stats, recent rooms, and manage user roles and permissions.
            </p>
          </Link>

          <Link
            to="/admin/showcase"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-berry/10 text-berry">
              <Palette className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              Home Showcase Doodles
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Draw custom doodles live with a prompt &amp; guess to feature on the home screen.
            </p>
          </Link>

          <Link
            to="/admin/doodles"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-mint/15 text-ink">
              <Palette className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              Doodles Moderation
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Search user doodles, inspect replays, and take them down.
            </p>
          </Link>

          <Link
            to="/admin/reports"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sunny/20 text-ink">
              <Flag className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              Moderation &amp; Reports
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Review user reports, take down doodles, and ban accounts.
            </p>
          </Link>

          <Link
            to="/admin/debug"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-grape/15 text-grape">
              <Bug className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              Debug Tools
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Give yourself XP, Points, and accessories to test the shop and unlocks.
            </p>
          </Link>

          <Link
            to="/admin/train"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-ocean/10 text-ocean">
              <Brain className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              AI Training Doodles
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Draw private doodles for the AI to learn from, with prompts from packs or your own.
            </p>
          </Link>

          <Link
            to="/admin/ai"
            className="group rounded-2xl border border-ink/10 bg-white p-6 transition hover:border-ink/30"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sunny/20 text-ink">
              <Sparkles className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink group-hover:underline">
              AI Model
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Retrain the AI without a restart, check its stats, and test any prompt.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}
