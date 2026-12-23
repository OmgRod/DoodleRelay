import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Gift, Heart, LogOut, Settings, ShieldCheck, User } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";
import TopNav from "@/components/TopNav";

export const Route = createFileRoute("/_authed/account")({
  ssr: false,
  head: () => ({ meta: [{ title: "Your Account — Doodle Relay" }] }),
  component: AccountLayout,
});

const TABS = [
  { to: "/account/settings", label: "Settings", icon: Settings },
  { to: "/account/doodles", label: "Your doodles", icon: User },
  { to: "/account/likes", label: "Liked doodles", icon: Heart },
  { to: "/account/affiliate", label: "Affiliate & Points", icon: Gift },
];

function AccountLayout() {
  const { user, logout } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (to) => pathname === to || pathname?.startsWith(`${to}/`);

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

        <nav aria-label="Account pages" className="mt-6 flex flex-wrap gap-2 border-b border-ink/10 pb-3">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.to);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-ink bg-ink text-paper"
                    : "border-transparent text-ink/60 hover:bg-ink/5 hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {tab.label}
              </Link>
            );
          })}
        </nav>

        <Outlet />
      </div>
    </div>
  );
}
