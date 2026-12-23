import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import StrokeBoard from "@/components/game/StrokeBoard";
import { downloadDoodle } from "@/lib/relay/exportDoodle";
import { deleteDoodle, setDoodleVisibility } from "@/lib/server-fns";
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

const VISIBILITY_OPTIONS = [
  { value: "public", label: "Public" },
  { value: "unlisted", label: "Unlisted" },
  { value: "private", label: "Private" },
];

export default function DoodleTile({ doodle, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [visibility, setVisibility] = useState(doodle.visibility || "public");
  const [savingVisibility, setSavingVisibility] = useState(false);
  const { user } = useAuth();
  const deleteDoodleFn = useServerFn(deleteDoodle);
  const setVisibilityFn = useServerFn(setDoodleVisibility);

  const canDelete = !!user && (doodle.created_by_id === user.id || can(user, "admin_panel"));

  const changeVisibility = async (next) => {
    const prev = visibility;
    setVisibility(next);
    setSavingVisibility(true);
    const result = await setVisibilityFn({ data: { doodleId: doodle.id, visibility: next } }).catch(() => null);
    setSavingVisibility(false);
    if (!result?.ok) {
      setVisibility(prev);
      toast.error(result?.message || "Couldn't change privacy. Try again.");
      return;
    }
    toast.success(`Doodle is now ${next}.`);
  };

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
          {canDelete && (
            <select
              aria-label="Who can see this doodle"
              title={
                visibility === "public"
                  ? "Public: listed on Explore and your profile"
                  : visibility === "unlisted"
                    ? "Unlisted: only people with the link can see it"
                    : "Private: only you and admins can see it"
              }
              value={visibility}
              disabled={savingVisibility}
              onChange={(e) => changeVisibility(e.target.value)}
              className="mt-1 w-full rounded-md border border-ink/15 bg-white px-1.5 py-1 text-[0.65rem] font-semibold text-ink/70 disabled:opacity-50"
            >
              {VISIBILITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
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
