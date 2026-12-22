import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import useQuickJoin from "@/lib/relay/useQuickJoin";

export const Route = createFileRoute("/quick")({
  ssr: false,
  head: () => ({ meta: [{ title: "Quick Join — Doodle Relay" }] }),
  component: QuickJoinPage,
});

function QuickJoinPage() {
  const navigate = useNavigate();
  const { waiting } = useQuickJoin((code) =>
    navigate({ to: "/room/$code", params: { code } })
  );

  return (
    <div className="grid min-h-screen place-items-center bg-background px-6">
      <div className="w-full max-w-sm text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-ink">
          <Loader2 className="h-6 w-6 animate-spin text-paper" />
        </div>
        <h1 className="mt-6 font-display text-2xl font-semibold text-ink">
          Finding a room…
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink/55">
          {waiting > 1
            ? `${waiting} players waiting — we'll open the room as soon as you're all here.`
            : "You're first in the queue. We'll open a room in a moment if nobody else turns up."}
        </p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-full border border-ink/15 bg-white px-5 py-2.5 text-sm font-semibold text-ink/60 transition hover:text-ink"
        >
          Cancel
        </Link>
      </div>
    </div>
  );
}