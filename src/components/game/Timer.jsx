import { useEffect, useState } from "react";

export default function Timer({ deadline, seconds }) {
  const [left, setLeft] = useState(() =>
    Math.max(0, Math.ceil(((deadline || 0) - Date.now()) / 1000)),
  );

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil(((deadline || 0) - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [deadline]);

  if (!deadline) {
    return <span className="font-mono text-xs font-semibold text-ink/45">No timer</span>;
  }

  const pct = seconds ? Math.max(0, Math.min(1, left / seconds)) : 0;
  const low = left <= 10;

  return (
    <div className="flex items-center gap-3">
      <span
        className={`font-mono text-sm font-semibold tabular-nums ${
          low ? "text-berry" : "text-ink/55"
        }`}
      >
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10">
        <div
          className={`h-full rounded-full ${low ? "bg-berry" : "bg-ink"}`}
          style={{ width: `${pct * 100}%`, transition: "width 200ms linear" }}
        />
      </div>
    </div>
  );
}