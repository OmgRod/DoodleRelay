import { createFileRoute } from "@tanstack/react-router";
import TopNav from "@/components/TopNav";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Privacy Policy - Doodle Relay" }] }),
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
              When you create an account or sign in with Google, GitHub, or Discord, we store your email
              address, display name, linked OAuth provider ID, and the doodles and game records you
              create. We also store your follows, likes, notifications, and room invites, and a record
              of rooms you join so we can remove inactive rooms and abusive connections.
            </p>
            <p>
              For accounts and progression we store your XP, level, Points balance, crowns, owned and
              equipped shop items (themes, brushes, avatar frames, titles, emoji packs and prompt packs),
              and a breakdown of match rewards so rewards are granted once per match. We also store your
              game settings and in-room actions such as votes, reactions, prompts and guesses so the game
              can run.
            </p>
            <p>
              For the affiliate program we store your personal invite code, a record of which accounts
              signed up through your link, and the reward status for each referral. To reduce alt accounts
              and abuse, we also store a salted one-way hash of the IP address used when an account
              registers. We do not store that IP address in plain text for this check, and we do not share
              it with other players.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">2. How We Use Information</h2>
            <p>
              We use your information solely to operate Doodle Relay, authenticate your sessions, and
              display your profile, doodles, level and game stats according to your privacy settings. We
              send notifications when someone follows you, becomes friends with you, invites you to a
              room, or likes your doodle.
            </p>
            <p>
              Your XP, level, Points, crowns and equipped cosmetics are used to run the progression and
              Points Shop features. Score mode points are added to your account Points. When you claim
              match rewards, we record the claim to prevent duplicate rewards.
            </p>
            <p>
              Affiliate codes and referral records are used to apply the invite bonus to both the referrer
              and the new verified account, enforce the limit of five rewarded friends per account, and
              reject self-referrals or alt accounts. Your invite code appears in your affiliate signup
              link. A referrer can see the display name and reward status of people who used their link.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">3. Privacy Controls &amp; Deletion</h2>
            <p>
              You can set your profile to Public, Friends only (players who follow each other), or
              Private, and choose which doodles are Public, Unlisted, or Private at any time from your
              Account Settings page. Your &quot;Show my game stats on my public profile&quot; setting also
              controls whether your level, XP, Points, crowns, games played and rounds are shown on your
              public profile. Your &quot;Show my doodles on my public profile&quot; setting controls your
              public doodle list.
            </p>
            <p>
              You can also turn off like notifications. When this is off, your likes are private: liking
              a doodle does not send a notification to its creator. Your list of liked doodles is always
              visible only to you.
            </p>
            <p>
              You can unlink OAuth providers, delete single doodles or all your doodles, or delete your
              account and its data at any time from your Account Settings page. Deleting your account
              also removes your referrals, unlocks, match reward records and affiliate records linked to
              that account, except where we must keep limited records to prevent abuse or meet legal
              obligations.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">4. Cookies &amp; Local Storage</h2>
            <p>
              We use a session token in your browser storage to keep you signed in, and local storage for
              preferences such as your chosen theme, sound setting, saved guest name and guest reward
              preview. Guest reward previews stay on your device and are not sent to us until you sign in
              and claim a match.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-ink">5. Contact</h2>
            <p>
              For privacy questions or requests about your data, use the account tools above or contact
              the Doodle Relay operator through the support details on the site where you play.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
