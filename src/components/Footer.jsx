import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Github, Globe, Pencil } from "lucide-react";

const textLink = "text-sm text-ink/55 transition hover:text-ink";
const externalLink = "group inline-flex items-center gap-1.5 text-sm text-ink/55 transition hover:text-ink";
const iconButton =
  "grid h-9 w-9 place-items-center rounded-full border border-ink/10 text-ink/60 transition hover:-translate-y-0.5 hover:border-ink/30 hover:bg-ink hover:text-paper";

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-ink/10 bg-white/60">
      <div className="h-0.5 w-full bg-gradient-to-r from-berry via-tangerine to-ocean" />
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr]">
        <div className="max-w-sm">
          <Link to="/" className="inline-flex items-center gap-2.5 font-display text-lg font-bold text-ink">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-ink text-paper shadow-sm">
              <Pencil className="h-4 w-4" />
            </span>
            Doodle Relay
          </Link>
          <p className="mt-3 text-sm leading-relaxed text-ink/55">
            A drawing telephone party game. Pass the sketch, guess the doodle, and watch the picture change in the funniest way.
          </p>
          <div className="mt-4 flex items-center gap-2">
            <a
              href="https://github.com/OmgRod/DoodleRelay"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Doodle Relay on GitHub"
              className={iconButton}
            >
              <Github className="h-4 w-4" />
            </a>
            <a
              href="https://omgrod.me"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="OmgRod's website"
              className={iconButton}
            >
              <Globe className="h-4 w-4" />
            </a>
          </div>
        </div>

        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/40">Play</h2>
          <ul className="mt-4 space-y-2.5">
            <li>
              <Link to="/" className={textLink}>
                Home
              </Link>
            </li>
            <li>
              <Link to="/quick" className={textLink}>
                Quick Join
              </Link>
            </li>
            <li>
              <Link to="/explore" className={textLink}>
                Explore
              </Link>
            </li>
            <li>
              <Link to="/shop" className={textLink}>
                Shop
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/40">More</h2>
          <ul className="mt-4 space-y-2.5">
            <li>
              <a
                href="https://github.com/OmgRod/DoodleRelay"
                target="_blank"
                rel="noopener noreferrer"
                className={externalLink}
              >
                GitHub repo
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </a>
            </li>
            <li>
              <a
                href="https://omgrod.me"
                target="_blank"
                rel="noopener noreferrer"
                className={externalLink}
              >
                OmgRod&apos;s website
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </a>
            </li>
            <li>
              <Link to="/terms" className={textLink}>
                Terms of Service
              </Link>
            </li>
            <li>
              <Link to="/privacy" className={textLink}>
                Privacy Policy
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-ink/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-1.5 px-6 py-4 text-xs text-ink/40 sm:flex-row">
          <span>Doodle Relay - free to play, made for fun.</span>
          <span className="inline-flex items-center gap-1.5">
            Built by{" "}
            <a
              href="https://omgrod.me"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-ink/60 transition hover:text-ink"
            >
              OmgRod
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
