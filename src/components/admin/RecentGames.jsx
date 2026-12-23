import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteGameRecord, clearGameRecords } from "@/lib/server-fns";

function formatWhen(when) {
  if (!when) return "-";
  const d = new Date(when);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export default function RecentGames({ games }) {
  const router = useRouter();
  const removeGame = useServerFn(deleteGameRecord);
  const clearGames = useServerFn(clearGameRecords);
  const [busy, setBusy] = useState("");
  const [clearing, setClearing] = useState(false);

  const list = games || [];

  const onDelete = async (game) => {
    if (!window.confirm("Delete this game record? This can't be undone.")) return;
    setBusy(game.id);
    const result = await removeGame({ data: { gameId: game.id } }).catch(() => null);
    setBusy("");
    if (result?.ok) {
      toast.success("Game record deleted");
      await router.invalidate();
    } else {
      toast.error(result?.message || "Could not delete the game record");
    }
  };

  const onClearAll = async () => {
    if (!window.confirm("Delete all recent game records? This can't be undone.")) return;
    setClearing(true);
    const result = await clearGames({ data: {} }).catch(() => null);
    setClearing(false);
    if (result?.ok) {
      toast.success("Recent games cleared");
      await router.invalidate();
    } else {
      toast.error(result?.message || "Could not clear recent games");
    }
  };

  return (
    <div className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-ink">Recent games</h2>
        {list.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={clearing || !!busy}
            onClick={onClearAll}
            className="h-8 rounded-full px-3 text-xs"
          >
            {clearing && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            Clear all
          </Button>
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-ink/10 bg-white">
        <table className="w-full min-w-[620px] text-sm text-ink/60">
          <thead>
            <tr className="border-b border-ink/10">
              <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Code</th>
              <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Player</th>
              <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Players</th>
              <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Rounds</th>
              <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">When</th>
              <th className="px-4 py-3 text-right text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Action</th>
            </tr>
          </thead>
          <tbody>
            {list.map((game) => (
              <tr key={game.id} className="border-b border-ink/5 last:border-0">
                <td className="px-4 py-2.5 font-mono font-semibold text-ink">{game.code || "-"}</td>
                <td className="px-4 py-2.5 text-ink">{game.player || "-"}</td>
                <td className="px-4 py-2.5 text-ink">{game.players}</td>
                <td className="px-4 py-2.5 text-ink">{game.rounds}</td>
                <td className="px-4 py-2.5 text-ink/60">{formatWhen(game.when)}</td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    disabled={busy === game.id || clearing}
                    onClick={() => onDelete(game)}
                    className="inline-flex items-center gap-1 rounded-full border border-berry/40 px-2.5 py-1 text-xs font-semibold text-berry transition hover:bg-berry/10 disabled:opacity-50"
                    aria-label="Delete game record"
                  >
                    {busy === game.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-sm text-ink/50">
                  No recent games.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
