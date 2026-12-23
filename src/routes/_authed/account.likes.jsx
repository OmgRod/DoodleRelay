import { createFileRoute, Link } from "@tanstack/react-router";
import StrokeBoard from "@/components/game/StrokeBoard";
import { listMyLikedDoodles } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/account/likes")({
  ssr: false,
  head: () => ({ meta: [{ title: "Liked Doodles — Doodle Relay" }] }),
  loader: async () => {
    const likedResult = await listMyLikedDoodles({ data: {} }).catch(() => ({ doodles: [] }));
    return { liked: likedResult.doodles || [] };
  },
  component: LikesPage,
});

function LikesPage() {
  const { liked } = Route.useLoaderData();

  return (
    <div className="mt-6">
      <p className="text-sm text-ink/55">Doodles you liked. This list is only visible to you.</p>
      {liked.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-dashed border-ink/15 bg-white/60 px-5 py-10 text-center">
          <p className="font-display text-base font-semibold text-ink">No liked doodles yet</p>
          <p className="mt-1 text-sm text-ink/50">Tap the heart on a doodle to save it here.</p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {liked.map((doodle) => (
            <div key={doodle.id} className="overflow-hidden rounded-2xl border border-ink/10 bg-white">
              <Link to="/doodle/$id" params={{ id: doodle.id }} className="block">
                <div className="relative aspect-[4/3] bg-[#FAFAFF]">
                  <StrokeBoard strokes={doodle.strokes} ar={doodle.ar} />
                </div>
              </Link>
              <div className="p-2.5">
                <p className="truncate font-display text-sm font-semibold text-ink">
                  {doodle.prompt || "Untitled"}
                </p>
                <p className="truncate text-[0.65rem] text-ink/40">
                  {doodle.player_name ? `by ${doodle.player_name}` : "Doodle Relay"}
                  {doodle.created_date
                    ? ` · ${new Date(doodle.created_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                    : ""}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
