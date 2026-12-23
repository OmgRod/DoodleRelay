import { createFileRoute } from "@tanstack/react-router";
import TopNav from "@/components/TopNav";
import { AFFILIATE_MAX, AFFILIATE_REWARD } from "@/lib/progression";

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
          <p className="text-xs text-ink/50">Last updated: December 23, 2026</p>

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
              You agree not to submit illegal, harassing, hateful, or abusive content in prompts, guesses,
              drawings, names, titles or chat, and not to disrupt rooms, servers, or other players. You also
              agree not to cheat, manipulate votes or scores, exploit bugs, or use bots or alternate accounts to
              farm rewards.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">3. User Content</h2>
            <p>
              You retain ownership of the doodles and prompts you create. By playing, you grant Doodle Relay a
              license to display your doodles within game rooms and, if your profile settings allow, on your public
              profile and in shareable chain images exported from the game.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">4. Accounts &amp; Termination</h2>
            <p>
              You are responsible for safeguarding your account credentials. We may suspend or terminate accounts
              that violate these terms, including accounts that abuse rewards, referrals, or the Points Shop.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">5. XP, Points, Crowns &amp; Points Shop</h2>
            <p>
              XP, levels, Points, crowns and shop items are virtual game rewards. They have no cash value, cannot
              be exchanged for money, and are not transferable between accounts. Points can be earned by playing
              matches, Score mode, Solo Endless and the affiliate program, and spent on cosmetic items such as
              themes, brush palettes, avatar frames, titles, emoji packs and prompt packs. Level-unlocked items
              are marked off sale and are granted only by reaching the required level.
            </p>
            <p>
              We may adjust reward rates, shop prices, item availability, level milestones or Point balances
              gained from bugs or abuse at any time. Purchases with Points are final and grant a license to use
              the cosmetic item on your account while the service runs.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">6. Affiliate Program</h2>
            <p>
              All signed-in players can share their affiliate signup link. When a new player signs up through a
              link and verifies their email, both the referrer and the new player receive a welcome bonus of{" "}
              {AFFILIATE_REWARD.xp} XP and {AFFILIATE_REWARD.points} Points, added automatically to their accounts.
              Each account can be rewarded for at most {AFFILIATE_MAX} successful referrals.
            </p>
            <p>
              Self-referrals, fake signups, duplicate accounts, alt accounts, and accounts created mainly to farm
              the bonus are not allowed and do not earn rewards. For example, a signup that uses the same email or
              appears to come from the same network as the referrer may be rejected. We may reject or reverse
              rewards and limit or remove access to the affiliate program if we detect abuse. The program is a
              free bonus feature and can be changed or stopped at any time.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">7. Game Modes &amp; Matching</h2>
            <p>
              Score mode and Solo Endless use fuzzy answer matching to award full or partial points for close
              guesses. Bots guess from drawings only and do not receive hidden prompt information. Scores and
              results are calculated by the game server and may be adjusted if a match is affected by a bug or
              abuse.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">8. Service Availability &amp; Changes</h2>
            <p>
              Doodle Relay is provided as-is, without warranties. Rooms, saved doodles, progression and rewards
              may be reset or interrupted for maintenance, updates, or technical issues. We may update these
              terms; continued use after changes means you accept the updated terms. See our Privacy Policy for
              how we handle personal data.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
