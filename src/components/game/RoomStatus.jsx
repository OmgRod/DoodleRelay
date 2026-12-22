import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

export default function RoomStatus({ title, body, loading }) {
  return (
    <div className="grid min-h-screen place-items-center bg-background px-5">
      <div className="w-full max-w-sm rounded-3xl border border-ink/10 bg-white p-7 text-center card-lift">
        {loading && (
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-ink/30" aria-hidden="true" />
        )}
        <h1 className="mt-3 font-display text-2xl font-semibold leading-tight text-ink">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink/55">{body}</p>
        {!loading && (
          <Link
            to="/"
            className="mt-5 inline-flex rounded-full bg-ink px-5 py-3 text-sm font-semibold text-paper transition hover:bg-ink/90"
          >
            Back to the start
          </Link>
        )}
      </div>
    </div>
  );
}