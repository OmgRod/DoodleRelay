import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Copy, Users, Volume2, VolumeX } from "lucide-react";
import AccountLink from "@/components/AccountLink";
import { sfx } from "@/lib/relay/sfx";
import { titleName } from "@/lib/progression";
import RoomQr from "./RoomQr";
import HostPlayersDialog from "./HostPlayersDialog";

export default function GameShell({ code, state, send, phase, children }) {
  const [copied, setCopied] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const isHost = !!state?.you?.isHost;

  useEffect(() => {
    setSoundOn(sfx.isEnabled());
  }, []);

  useEffect(() => {
    if (phase) sfx.pop();
  }, [phase]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    sfx.setEnabled(next);
    if (next) sfx.pop();
  };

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
        <Link to="/" aria-label="Doodle Relay home" className="flex items-center gap-2.5">
          <img src="/favicon.png" alt="Doodle Relay" className="h-8 w-8 rounded-lg object-cover" />
          <span className="hidden font-display text-base font-bold text-ink sm:inline">
            Doodle Relay
          </span>
        </Link>

        {phase && (
          <span className="shrink-0 rounded-full bg-ink/5 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink/50">
            {phase}
          </span>
        )}
        {state?.you?.isSaboteur && (
          <span className="hidden shrink-0 rounded-full bg-berry/15 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-berry sm:inline">
            You are the Secret Saboteur
          </span>
        )}
        {state?.you?.title && (
          <span className="hidden shrink-0 rounded-full bg-grape/10 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-grape md:inline">
            {titleName(state.you.title) || state.you.title}
          </span>
        )}

        <div className="ml-auto flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundOn ? "Mute sound effects" : "Turn on sound effects"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-ink/15 bg-white text-ink/60 transition hover:border-ink/35 hover:text-ink"
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => setPlayersOpen(true)}
              aria-label="Manage players"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:border-ink/35"
            >
              <Users className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Players</span>
            </button>
          )}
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

      {isHost && (
        <HostPlayersDialog
          open={playersOpen}
          onOpenChange={setPlayersOpen}
          seats={state?.seats || []}
          send={send}
          you={state?.you}
        />
      )}
    </div>
  );
}
