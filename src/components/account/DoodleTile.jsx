import { Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import StrokeBoard from "@/components/game/StrokeBoard";
import { downloadDoodle } from "@/lib/relay/exportDoodle";

function dateLabel(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function DoodleTile({ doodle }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white">
      <Link to="/doodle/$id" params={{ id: doodle.id }} className="block">
        <div className="relative aspect-[4/3] bg-[#FAFAFF]">
          <StrokeBoard strokes={doodle.strokes} ar={doodle.ar} />
        </div>
      </Link>
      <div className="flex items-start justify-between gap-2 p-2.5">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold text-ink">
            {doodle.prompt || "Untitled"}
          </p>
          <p className="truncate text-[0.65rem] text-ink/40">
            {dateLabel(doodle.created_date)}
            {doodle.room_code ? ` · ${doodle.room_code}` : ""}
          </p>
        </div>
        <button
          onClick={() => downloadDoodle(doodle)}
          aria-label="Download this doodle"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink/40 transition hover:bg-ink/5 hover:text-ink"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}