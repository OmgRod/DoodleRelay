// src/components/game/WaitingPanel.jsx
import { Check } from "lucide-react";

export default function WaitingPanel({ seats, label }) {
  const safeSeats = Array.isArray(seats) ? seats : [];
  const pending = safeSeats.filter((seat) => !seat.done);

  return (
    <div className="rounded-2xl border border-ink/10 bg-white px-3 py-2.5">
      <p className="flex items-center gap-2 text-xs font-semibold text-ink">
        {pending.length ? (
          <>
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-berry/70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-berry" />
            </span>
            {label} - waiting on {pending.length}
          </>
        ) : (
          <span className="animate-in zoom-in-95 text-minty">Everyone&apos;s in!</span>
        )}
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {safeSeats.map((seat) => (
          <li
            key={seat.seat}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.7rem] font-medium transition-colors ${
              seat.done ? "bg-minty/15 text-ink" : "bg-ink/5 text-ink/45"
            }`}
          >
            {seat.done ? (
              <Check className="h-3 w-3" />
            ) : (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink/30" />
            )}
            {seat.name || "…"}
            {seat.isBot ? " · bot" : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
