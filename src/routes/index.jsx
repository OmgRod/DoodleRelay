import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Pencil, Sparkles, Users, Smartphone, Zap, ShoppingBag, Gamepad2, Gift } from "lucide-react";
import { toast } from "sonner";
import TopNav from "@/components/TopNav";
import JoinForm from "@/components/home/JoinForm";
import ChainPreview from "@/components/home/ChainPreview";
import { AFFILIATE_MAX, AFFILIATE_REWARD } from "@/lib/progression";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Home - Doodle Relay" },
      {
        name: "description",
        content:
          "Everyone starts with a prompt, then the drawings get passed around until nobody remembers what it was. A free multiplayer party game for 2–12 players on any device.",
      },
    ],
  }),
  component: Home,
});

const STEPS = [
  {
    icon: Pencil,
    title: "Everyone gets a prompt",
    body: "Type your own or borrow one of ours. Short and silly works best.",
    tone: "bg-berry/10 text-berry",
  },
  {
    icon: Sparkles,
    title: "Draw it. Badly.",
    body: "You get 90 seconds and a wobbly brush. Stick figures are encouraged.",
    tone: "bg-ocean/10 text-ocean",
  },
  {
    icon: Users,
    title: "Pass it around",
    body: "The next player guesses your drawing, then someone draws that guess. Repeat until chaos.",
    tone: "bg-minty/15 text-minty",
  },
];

function Home() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch("/api/relay/rooms", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.code) throw new Error("No room code");
      navigate({ to: "/room/$code", params: { code: data.code } });
    } catch {
      setCreating(false);
      toast.error("Couldn't create a room. Try again.");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <TopNav />

      <main>
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 dot-grid opacity-40 [mask-image:radial-gradient(70%_60%_at_50%_0%,black,transparent)]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pb-16 pt-8 lg:grid-cols-2 lg:gap-10 lg:pt-16">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-ink/55">
                <span className="h-1.5 w-1.5 rounded-full bg-minty" />
                Party game · 2–12 players
              </span>
              <h1 className="mt-6 font-display text-[2.75rem] font-semibold leading-[1.02] tracking-tight text-ink sm:text-6xl">
                Telephone, but with{" "}
                <span className="squiggle">drawings</span>.
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink/65">
                Everyone writes a prompt, then the drawings get passed around.
                By the end nobody knows what the original was - that's the fun
                part.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  onClick={create}
                  disabled={creating}
                  className="group inline-flex items-center justify-center gap-2 rounded-full bg-ink px-7 py-4 text-base font-semibold text-paper transition hover:bg-ink/90 active:scale-[0.99] disabled:opacity-60"
                >
                  {creating ? "Creating room…" : "Create a room"}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </button>
                <Link
                  to="/quick"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-ink/15 bg-white px-6 py-4 text-base font-semibold text-ink transition hover:border-ink/35 active:scale-[0.99]"
                >
                  <Zap className="h-4 w-4 text-berry" />
                  Quick Join
                </Link>
              </div>
              <div className="mt-3 sm:w-64">
                <JoinForm />
              </div>

              <p className="mt-5 flex max-w-lg items-start gap-2 text-sm text-ink/50">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Guests jump in instantly - no sign-up needed. Phones, tablets and laptops all play
                  together. Signing in unlocks XP, Points, custom themes, saved doodles and shop rewards.
                </span>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  to="/solo"
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
                >
                  <Gamepad2 className="h-3.5 w-3.5" /> Solo Endless
                </Link>
                <Link
                  to="/shop"
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
                >
                  <ShoppingBag className="h-3.5 w-3.5" /> Points Shop
                </Link>
                <Link
                  to="/account/affiliate"
                  className="inline-flex items-center gap-1.5 rounded-full border border-grape/30 bg-grape/10 px-3 py-1.5 text-xs font-semibold text-ink/80 transition hover:border-grape/60 hover:text-ink"
                >
                  <Gift className="h-3.5 w-3.5 text-grape" /> Invite friends: +{AFFILIATE_REWARD.xp} XP +{AFFILIATE_REWARD.points} pts each
                </Link>
              </div>
              <p className="mt-2 text-[0.7rem] text-ink/45">
                Affiliate program: earn the bonus for up to {AFFILIATE_MAX} verified friends. Get your link in Account settings.
              </p>
            </div>

            <ChainPreview />
          </div>
        </section>

        <section id="how" className="border-t border-ink/10 bg-white/60">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Three rounds is all it takes
            </h2>
            <p className="mt-3 max-w-xl text-ink/60">
              A full game takes about ten minutes. Bring a friend or let the
              bots fill the empty seats.
            </p>
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {STEPS.map((step, i) => (
                <div
                  key={step.title}
                  className="rounded-2xl border border-ink/10 bg-white p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className={`grid h-10 w-10 place-items-center rounded-xl ${step.tone}`}>
                      <step.icon className="h-5 w-5" />
                    </span>
                    <span className="font-display text-sm font-semibold text-ink/25">
                      0{i + 1}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-semibold text-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink/60">
                    {step.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

    </div>
  );
}