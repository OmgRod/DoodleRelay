import { createFileRoute } from "@tanstack/react-router";
import TopNav from "@/components/TopNav";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Privacy Policy — Doodle Relay" }] }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <article className="space-y-5 rounded-2xl border border-ink/10 bg-white p-6 sm:p-8 text-sm leading-relaxed text-ink/80">
          <h1 className="font-display text-2xl font-bold text-ink">Privacy Policy</h1>
          <p className="text-xs text-ink/50">Last updated: December 21, 2026</p>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">1. Information We Collect</h2>
            <p>
              When you create an account or sign in with Google, GitHub, or Discord, we store your email address,
              display name, linked OAuth provider ID, and the doodles and game records you create.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">2. How We Use Information</h2>
            <p>
              We use your information solely to operate Doodle Relay, authenticate your sessions, and display your
              doodles and stats according to your privacy settings.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">3. Privacy Controls &amp; Deletion</h2>
            <p>
              You can make your profile private, hide your doodles or stats, unlink OAuth providers, or delete your
              doodles and game records at any time from your Account Settings page.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
