import { useEffect, useState } from "react";
import { Dices } from "lucide-react";
import { hasProfanity } from "@/lib/profanity";

const NAMES = [
  "Doodle Dan", "Squiggle", "Captain Crayon", "Wobbly Wendy", "Ink Stain",
  "Pencil Pete", "Scribble Sue", "Mr. Marker", "Chalky", "Blot",
  "Ziggy", "Smudge", "Tiny Picasso", "Crayon Kid", "Felt Tip",
];

export default function NameGate({ code, onJoin }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("relayName");
      if (saved && !hasProfanity(saved)) setName(saved);
    } catch {
      /* ignore storage access */
    }
  }, []);

  const submit = (event) => {
    event.preventDefault();
    const clean = name.replace(/\s+/g, " ").trim().slice(0, 16);
    if (!clean) return;
    if (hasProfanity(clean)) {
      setError("Please keep it clean - remove offensive words.");
      return;
    }
    setError("");
    try {
      localStorage.setItem("relayName", clean);
    } catch {
      /* ignore storage access */
    }
    onJoin(clean);
  };

  const surprise = () => setName(NAMES[Math.floor(Math.random() * NAMES.length)]);

  return (
    <div className="grid min-h-screen place-items-center bg-background px-5">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl border border-ink/10 bg-white p-7 card-lift"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink/40">
          Room {code}
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold leading-tight text-ink">
          What should we call you?
        </h1>
        <p className="mt-2 text-sm text-ink/55">
          It goes on your doodles. Choose wisely.
        </p>

        <div className="mt-5 flex items-center gap-2">
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError("");
            }}
            maxLength={16}
            placeholder="Your name"
            aria-label="Your name"
            className="min-w-0 flex-1 rounded-full border border-ink/15 bg-white px-4 py-3 text-sm text-ink outline-none focus:border-ink/40"
          />
          <button
            type="button"
            onClick={surprise}
            aria-label="Pick a random name"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ink/15 text-ink/50 transition hover:text-ink"
          >
            <Dices className="h-4 w-4" />
          </button>
        </div>

        {error && <p className="mt-2 text-xs font-medium text-berry">{error}</p>}

        <button
          type="submit"
          disabled={!name.trim()}
          className="mt-4 w-full rounded-full bg-ink py-3.5 text-sm font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-40"
        >
          Let's doodle
        </button>
      </form>
    </div>
  );
}