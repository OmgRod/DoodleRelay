import { Link } from "@tanstack/react-router";

export default function Footer() {
  return (
    <footer className="mx-auto mt-auto flex max-w-6xl flex-col items-center gap-2 px-6 py-8 text-xs text-ink/45 sm:flex-row sm:items-center sm:justify-between">
      <span>Doodle Relay - a drawing telephone party game.</span>
      <div className="flex items-center gap-4">
        <Link to="/terms" className="hover:text-ink hover:underline">
          Terms of Service
        </Link>
        <span>·</span>
        <Link to="/privacy" className="hover:text-ink hover:underline">
          Privacy Policy
        </Link>
      </div>
    </footer>
  );
}
