import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Compass, Menu, X } from "lucide-react";
import AccountLink from "@/components/AccountLink";

export default function TopNav() {
  const [open, setOpen] = useState(false);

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
          <Link to="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/70 transition hover:text-ink">
            <Compass className="h-4 w-4" /> Explore
          </Link>
          <a href="/#how" className="text-sm font-medium text-ink/70 transition hover:text-ink">
            How it works
          </a>
          <AccountLink />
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
              <Compass className="h-4 w-4" /> Explore Doodles
            </Link>
            <a
              href="/#how"
              onClick={() => setOpen(false)}
              className="text-sm font-medium text-ink/80"
            >
              How it works
            </a>
            <div onClick={() => setOpen(false)}>
              <AccountLink />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
