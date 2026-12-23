import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/relay/sfx";

export default function Timer({ deadline, seconds }) {
  const [left, setLeft] = useState(() =>
    Math.max(0, Math.ceil(((deadline || 0) - Date.now()) / 1000)),
  );
  const lastTickRef = useRef(-1);

  useEffect(() => {
    lastTickRef.current = -1;
  }, [deadline]);

  useEffect(() => {
    const tick = () => {
      const nextLeft = Math.max(0, Math.ceil(((deadline || 0) - Date.now()) / 1000));
      setLeft(nextLeft);
      if (deadline && nextLeft > 0 && nextLeft <= 5 && nextLeft !== lastTickRef.current) {
        lastTickRef.current = nextLeft;
        sfx.tick();
      } else if (nextLeft > 5) {
        lastTickRef.current = -1;
      }
    };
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