import { createFileRoute } from "@tanstack/react-router";
import TopNav from "@/components/TopNav";
import { TermsPolicyContent } from "@/components/legal/PolicyContent";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms of Service - Doodle Relay" }] }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <article className="space-y-5 rounded-2xl border border-ink/10 bg-white p-6 sm:p-8 text-sm leading-relaxed text-ink/80">
          <TermsPolicyContent />
        </article>
      </div>
    </div>
  );
}
