import { createFileRoute } from "@tanstack/react-router";
import TopNav from "@/components/TopNav";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms of Service — Doodle Relay" }] }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <article className="space-y-5 rounded-2xl border border-ink/10 bg-white p-6 sm:p-8 text-sm leading-relaxed text-ink/80">
          <h1 className="font-display text-2xl font-bold text-ink">Terms of Service</h1>
          <p className="text-xs text-ink/50">Last updated: December 21, 2026</p>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">1. Acceptance of Terms</h2>
            <p>
              By accessing or playing Doodle Relay, you agree to be bound by these Terms of Service. If you do not
              agree, please do not use the service.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">2. Acceptable Use</h2>
            <p>
              You agree not to submit illegal, harassing, hateful, or abusive content in prompts, guesses, or
              drawings, and not to disrupt rooms, servers, or other players.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">3. User Content</h2>
            <p>
              You retain ownership of the doodles and prompts you create. By playing, you grant Doodle Relay a
              license to display your doodles within game rooms and, if your profile settings allow, on your public
              profile.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">4. Accounts &amp; Termination</h2>
            <p>
              You are responsible for safeguarding your account credentials. We may suspend or terminate accounts
              that violate these terms.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
