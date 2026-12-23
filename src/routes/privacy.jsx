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
          <p className="text-xs text-ink/50">Last updated: December 23, 2026</p>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">1. Information We Collect</h2>
            <p>
              When you create an account or sign in with Google, GitHub, or Discord, we store your email address,
              display name, linked OAuth provider ID, and the doodles and game records you create. We also store
              your follows, likes, notifications, and room invites, and a record of rooms you join so we can remove
              inactive rooms and abusive connections.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">2. How We Use Information</h2>
            <p>
              We use your information solely to operate Doodle Relay, authenticate your sessions, and display your
              doodles and stats according to your privacy settings. We send notifications when someone follows you,
              becomes friends with you, invites you to a room, or likes your doodle.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">3. Privacy Controls &amp; Deletion</h2>
            <p>
              You can set your profile to Public, Friends only (players who follow each other), or Private, hide your
              doodles or stats, and choose who can see each doodle (Public, Unlisted, or Private) at any time from
              your Account Settings page.
            </p>
            <p>
              You can also turn off like notifications. When this is off, your likes are private: liking a doodle
              does not send a notification to its creator. Your list of liked doodles is always visible only to you.
            </p>
            <p>
              You can unlink OAuth providers, delete single doodles or all your doodles, or delete your account and
              its data at any time from your Account Settings page.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
