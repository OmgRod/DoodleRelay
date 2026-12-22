import { Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/AuthContext";
import { initialsOf } from "@/lib/relay/tones";

export default function AccountLink({ compact = false }) {
  const { user, isLoadingAuth, navigateToLogin } = useAuth();
  if (isLoadingAuth) return null;

  if (!user) {
    return (
      <button
        onClick={navigateToLogin}
        className="rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
      >
        Sign in
      </button>
    );
  }

  const name = user.full_name || user.email || "You";

  if (compact) {
    return (
      <Link
        to="/account"
        aria-label="Your doodles"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-grape text-[0.7rem] font-bold text-white transition hover:bg-grape/90"
      >
        {initialsOf(name)}
      </Link>
    );
  }

  return (
    <Link
      to="/account"
      className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-2 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
    >
      <span className="grid h-5 w-5 place-items-center rounded-full bg-grape text-[0.6rem] font-bold text-white">
        {initialsOf(name)}
      </span>
      Your doodles
    </Link>
  );
}