import { createFileRoute } from "@tanstack/react-router";
import AffiliateCard from "@/components/account/AffiliateCard";
import ProgressionCard from "@/components/account/ProgressionCard";

export const Route = createFileRoute("/_authed/account/affiliate")({
  ssr: false,
  head: () => ({ meta: [{ title: "Affiliate & Points — Doodle Relay" }] }),
  component: AffiliatePage,
});

function AffiliatePage() {
  return (
    <div className="mt-6 space-y-5">
      <div>
        <h2 className="font-display text-xl font-semibold text-ink">Affiliate &amp; Points</h2>
        <p className="mt-1 text-sm text-ink/55">
          Track your level and Points balance, then invite friends to earn even more Points for the
          Points Shop.
        </p>
      </div>
      <ProgressionCard />
      <AffiliateCard />
    </div>
  );
}
