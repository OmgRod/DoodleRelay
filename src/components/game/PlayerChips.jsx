const TONES = ["bg-berry", "bg-ocean", "bg-minty", "bg-tangerine", "bg-grape", "bg-ink"];

export default function PlayerChips({ seats, max = 6 }) {
  const shown = seats.slice(0, max);
  const rest = seats.length - shown.length;

  return (
    <div className="flex items-center">
      {shown.map((seat, i) => (
        <span
          key={seat.seat}
          title={seat.name || "Joining…"}
          className={`-ml-2 grid h-8 w-8 place-items-center rounded-full border-2 border-white text-xs font-semibold text-white first:ml-0 ${
            TONES[i % TONES.length]
          } ${seat.connected ? "" : "opacity-40"}`}
        >
          {(seat.name || "?").slice(0, 1).toUpperCase()}
        </span>
      ))}
      {rest > 0 && (
        <span className="-ml-2 grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-ink/10 text-xs font-semibold text-ink">
          +{rest}
        </span>
      )}
    </div>
  );
}