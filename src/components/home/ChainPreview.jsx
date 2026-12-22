import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { base44 } from "@/api/base44Client";
import StrokeBoard from "@/components/game/StrokeBoard";
import { sliceStrokesByPoints, totalStrokePoints } from "@/lib/relay/animateStrokes";

function CatDoodle() {
  return (
    <svg
      viewBox="0 0 120 90"
      className="h-full w-full"
      fill="none"
      stroke="#2C2249"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M42 40 L37 19 L55 30" />
      <path d="M78 40 L83 19 L65 30" />
      <circle cx="60" cy="53" r="25" fill="#fff" />
      <path d="M52 30 L60 11 L68 30 Z" fill="#FFCE48" />
      <circle cx="60" cy="10" r="2.6" fill="#FF488A" stroke="none" />
      <circle cx="51" cy="51" r="2.2" fill="#2C2249" stroke="none" />
      <circle cx="69" cy="51" r="2.2" fill="#2C2249" stroke="none" />
      <path d="M55 62 Q60 67 65 62" />
      <path d="M35 55 L20 52 M35 62 L22 65 M85 55 L100 52 M85 62 L98 65" strokeWidth="2" />
    </svg>
  );
}

const CARD = "absolute inset-x-0 rounded-[1.6rem] border border-ink/10 bg-white p-5 card-lift";

export default function ChainPreview() {
  const [showcase, setShowcase] = useState(null);
  const [pointLimit, setPointLimit] = useState(0);

  useEffect(() => {
    base44.entities.ShowcaseDoodle.list("-created_date", 20)
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.items || [];
        if (list.length) {
          const picked = list[Math.floor(Math.random() * list.length)];
          setShowcase(picked);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const total = totalStrokePoints(showcase?.strokes || []);
    if (!total) return undefined;
    setPointLimit(0);
    const step = Math.max(1, Math.ceil(total / 120));
    let pauseTicks = 0;
    const id = setInterval(() => {
      setPointLimit((c) => {
        if (c >= total) {
          if (pauseTicks < 66) {
            pauseTicks += 1;
            return total;
          }
          pauseTicks = 0;
          return 0;
        }
        return c + step;
      });
    }, 30);
    return () => clearInterval(id);
  }, [showcase]);

  const promptText = showcase?.prompt || "A cat wearing a party hat";
  const guessText = showcase?.guess || "A cat that sat on a bee";

  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="relative h-[31rem]">
        <div className={`${CARD} top-0 -rotate-3`}>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink/40">
            Round 1 · the prompt
          </p>
          <p className="mt-3 font-display text-2xl leading-tight text-ink">
            “{promptText}”
          </p>
        </div>

        <div className={`${CARD} top-[7rem] rotate-2`}>
          <div className="flex items-center justify-between">
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink/40">
              Round 2 · the drawing
            </p>
            {showcase?.id && (
              <Link
                to="/doodle/$id"
                params={{ id: showcase.id }}
                className="text-[0.68rem] font-semibold text-berry hover:underline"
              >
                Watch replay →
              </Link>
            )}
          </div>
          <div
            className="relative mt-2 aspect-[4/3] w-full overflow-hidden rounded-xl border border-ink/10"
            style={{ backgroundColor: "#ffffff" }}
          >
            {showcase?.strokes?.length ? (
              <StrokeBoard
                strokes={sliceStrokesByPoints(showcase.strokes, pointLimit)}
                ar={showcase.ar || 4 / 3}
              />
            ) : (
              <CatDoodle />
            )}
          </div>
        </div>

        <div className={`${CARD} bottom-0 -rotate-1`}>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink/40">
            Round 3 · the guess
          </p>
          <p className="mt-3 font-display text-2xl leading-tight text-ink">
            “{guessText}”
          </p>
        </div>
      </div>
    </div>
  );
}
