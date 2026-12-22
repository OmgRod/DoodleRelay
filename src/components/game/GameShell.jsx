import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import AccountLink from "@/components/AccountLink";
import PlayerChips from "./PlayerChips";
import RoomQr from "./RoomQr";

export default function GameShell({ code, state, phase, children }) {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    const url = `${window.location.origin}/room/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="dot-grid flex h-[100dvh] flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center gap-2 border-b border-ink/10 bg-white/85 px-2.5 py-2 backdrop-blur sm:gap-3 sm:px-5">
        <Link to="/" aria-label="Doodle Relay home" className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-ink">
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="#FFCE48"
              strokeWidth="2.6"
              strokeLinecap="round"
            >
              <path d="M4 16c3-6 5 4 8-2s5 2 8-4" />
            </svg>
          </span>
          <span className="hidden font-display text-base font-semibold tracking-tight text-ink sm:inline">
            Doodle Relay
          </span>
        </Link>

        {phase && (
          <span className="shrink-0 rounded-full bg-ink/5 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink/50">
            {phase}
          </span>
        )}

        <div className="ml-auto flex min-w-0 items-center gap-2">
          <PlayerChips seats={state.seats} />
          <RoomQr code={code} />
          <button
            onClick={copyLink}
            aria-label="Copy the invite link"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-ink transition hover:border-ink/35"
          >
            {code}
            {copied ? (
              <Check className="h-3 w-3 text-minty" />
            ) : (
              <Copy className="h-3 w-3 text-ink/40" />
            )}
          </button>
          <AccountLink compact />
        </div>
      </header>

      <main className="relative flex min-h-0 flex-1 flex-col p-2 sm:p-4">{children}</main>
    </div>
  );
}