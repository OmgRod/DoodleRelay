import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Menu, Search, X } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import UserAvatar from "@/components/account/UserAvatar";

export default function TopNav() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-ink/10 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5" onClick={() => setOpen(false)}>
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-ink">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#FFCE48" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 16c3-6 6 2 9-4s6 2 9-4" />
            </svg>
          </span>
          <span className="font-display text-base font-bold text-ink">Doodle Relay</span>
        </Link>

        <nav className="hidden items-center gap-5 sm:flex">
          <Link
            to="/explore"
            onClick={() => setOpen(false)}
            className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
          >
            <Search className="h-3.5 w-3.5" /> Explore
          </Link>
          <Link
            to="/account"
            className={`grid place-items-center rounded-full shrink-0 transition ${user?.profileImage ? "border border-ink/15 bg-white" : "bg-grape text-white"}`}
            aria-label="Your account"
          >
            <UserAvatar profileImage={user?.profileImage} name={user?.full_name || user?.email} size={7} className="h-9 w-9" />
          </Link>
        </nav>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="grid h-9 w-9 place-items-center rounded-xl border border-ink/15 text-ink sm:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-ink/10 bg-white px-4 py-3 sm:hidden">
          <div className="flex flex-col gap-3">
            <Link
              to="/explore"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-2 text-sm font-medium text-ink/80"
            >
              Explore Doodles
            </Link>
            <div onClick={() => setOpen(false)}>
              <Link
                to="/account"
                className={`inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink`}
              >
                <UserAvatar profileImage={user?.profileImage} name={user?.full_name || user?.email} size={5} className="h-5 w-5" />
                Your account
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
