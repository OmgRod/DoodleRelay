import { Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/AuthContext";
import UserAvatar from "@/components/account/UserAvatar";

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
        to="/account/settings"
        aria-label="Your account"
        className={`grid place-items-center rounded-full shrink-0 transition ${user.profileImage ? "border border-ink/15 bg-white" : "bg-grape text-white"}`}
      >
        <UserAvatar profileImage={user.profileImage} name={name} size={6} className="h-8 w-8" />
      </Link>
    );
  }

  return (
    <Link
      to="/account/settings"
      className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-2 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
    >
      <UserAvatar profileImage={user.profileImage} name={name} size={5} className="h-5 w-5" />
      <span className="hidden sm:inline">Your doodles</span>
    </Link>
  );
}
