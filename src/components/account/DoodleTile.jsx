import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Trash2 } from "lucide-react";
import StrokeBoard from "@/components/game/StrokeBoard";
import { downloadDoodle } from "@/lib/relay/exportDoodle";
import { deleteDoodle } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";
import { can } from "@/lib/permissions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

function dateLabel(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function DoodleTile({ doodle, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const deleteDoodleFn = useServerFn(deleteDoodle);

  const canDelete = !!user && (doodle.created_by_id === user.id || can(user, "admin_panel"));

  const remove = async () => {
    setBusy(true);
    try {
      const result = await deleteDoodleFn({ data: { doodleId: doodle.id } });
      if (result?.ok) {
        onDeleted?.();
      } else {
        console.error("Failed to delete doodle:", result?.message || result);
      }
    } catch (err) {
      console.error("Delete doodle error:", err);
    } finally {
      setBusy(false);
    }
  };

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
        <div className="flex items-center gap-1">
          <button
            onClick={() => downloadDoodle(doodle)}
            aria-label="Download this doodle"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink/40 transition hover:bg-ink/5 hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          {canDelete && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  aria-label="Delete this doodle"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink/40 transition hover:bg-berry/10 hover:text-berry"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this doodle?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently remove the drawing and can't be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={remove} disabled={busy}>
                    {busy ? "Deleting…" : "Delete"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
    </div>
  );
}
