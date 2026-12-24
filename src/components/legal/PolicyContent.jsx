import { AFFILIATE_MAX, AFFILIATE_REWARD } from "@/lib/progression";
import { PRIVACY_VERSION, TERMS_VERSION, formatPolicyTimestamp } from "@/lib/legal";

export function TermsPolicyContent() {
  return (
    <div className="space-y-5 text-sm leading-relaxed text-ink/80">
      <h1 className="font-display text-2xl font-bold text-ink">Terms of Service</h1>
      <p className="text-xs text-ink/50">Last updated: {formatPolicyTimestamp(TERMS_VERSION)}</p>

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
          may be reset or interrupted for maintenance, updates, or technical issues. If we change these
          terms or our Privacy Policy, we will record the exact version date and ask signed-in users to
          review and accept the current versions before they continue using Doodle Relay. If you do not
          agree to the updated policies, you can decline and delete your account. See our Privacy Policy for
          how we handle personal data.
        </p>
      </section>
    </div>
  );
}

export function PrivacyPolicyContent() {
  return (
    <div className="space-y-5 text-sm leading-relaxed text-ink/80">
      <h1 className="font-display text-2xl font-bold text-ink">Privacy Policy</h1>
      <p className="text-xs text-ink/50">Last updated: {formatPolicyTimestamp(PRIVACY_VERSION)}</p>

      <section className="space-y-2">
        <h2 className="font-semibold text-ink">1. Information We Collect</h2>
        <p>
          When you create an account or sign in with Google, GitHub, or Discord, we store your email
          address, display name, linked OAuth provider ID, and the doodles and game records you create. We
          also store your follows, likes, notifications, and room invites, and a record of rooms you join so
          we can remove inactive rooms and abusive connections.
        </p>
        <p>
          For accounts and progression we store your XP, level, Points balance, crowns, owned and equipped
          shop items (themes, brushes, avatar frames, titles, emoji packs and prompt packs), and a breakdown
          of match rewards so rewards are granted once per match. We also store your game settings and
          in-room actions such as votes, reactions, prompts and guesses so the game can run.
        </p>
        <p>
          When you accept our Terms of Service and Privacy Policy, we store which version of each policy you
          accepted. This lets us show the right notice when a policy changes and keep a record of your
          agreement.
        </p>
        <p>
          For the affiliate program we store your personal invite code, a record of which accounts signed up
          through your link, and the reward status for each referral. To reduce alt accounts and abuse, we
          also store a salted one-way hash of the IP address used when an account registers. We do not store
          that IP address in plain text for this check, and we do not share it with other players.
        </p>
        <p>
          With your consent, we also collect general usage analytics with our self-hosted Umami instance.
          This can include the page path (with player and doodle IDs replaced by placeholders such as
          /u/:id and /doodle/:id), referrer, time of visit, browser and operating system type, device type,
          screen size, language, and approximate country from your IP address. We use it to count visits,
          monthly active users and popular pages. We do not use it for advertising, and we do not build
          personal profiles from it.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-ink">2. How We Use Information</h2>
        <p>
          We use your information solely to operate Doodle Relay, authenticate your sessions, and display
          your profile, doodles, level and game stats according to your privacy settings. We send
          notifications when someone follows you, becomes friends with you, invites you to a room, or likes
          your doodle.
        </p>
        <p>
          Your XP, level, Points, crowns and equipped cosmetics are used to run the progression and Points
          Shop features. Score mode points are added to your account Points. When you claim match rewards, we
          record the claim to prevent duplicate rewards.
        </p>
        <p>
          Affiliate codes and referral records are used to apply the invite bonus to both the referrer and
          the new verified account, enforce the limit of five rewarded friends per account, and reject
          self-referrals or alt accounts. Your invite code appears in your affiliate signup link. A referrer
          can see the display name and reward status of people who used their link.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-ink">3. Bot Training on Public Doodles</h2>
        <p>
          Public doodles that appear on your public profile are used to train the bots that create doodles
          and suggest prompts on Doodle Relay. A doodle is included only when it is marked Public, is not
          hidden, is shown on your public profile, and your profile is Public. We train a lightweight model
          on our AI server when the server starts and refresh it about once a week using the current list of
          public doodles.
        </p>
        <p>
          If you make a doodle Private or Unlisted, hide it, turn off &quot;Show my doodles on my public
          profile&quot;, set your profile to Private, or delete it, it is left out of the next weekly
          training run. Do not mark a doodle Public if you do not want it used to train the bots.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-ink">4. Privacy Controls &amp; Deletion</h2>
        <p>
          You can set your profile to Public, Friends only (players who follow each other), or Private, and
          choose which doodles are Public, Unlisted, or Private at any time from your Account Settings page.
          Your &quot;Show my game stats on my public profile&quot; setting also controls whether your level,
          XP, Points, crowns, games played and rounds are shown on your public profile. Your &quot;Show my
          doodles on my public profile&quot; setting controls your public doodle list.
        </p>
        <p>
          You can also turn off like notifications. When this is off, your likes are private: liking a
          doodle does not send a notification to its creator. Your list of liked doodles is always visible
          only to you.
        </p>
        <p>
          You can unlink OAuth providers, delete single doodles or all your doodles, or delete your account
          and its data at any time from your Account Settings page. Deleting your account also removes your
          referrals, unlocks, match reward records and affiliate records linked to that account, except
          where we must keep limited records to prevent abuse or meet legal obligations.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-ink">5. Cookies &amp; Local Storage</h2>
        <p>
          We use a session token in your browser storage to keep you signed in, local storage for
          preferences such as your chosen theme, sound setting, saved guest name and guest reward preview,
          and a first-party consent cookie (dr_analytics_consent) to remember whether you allowed
          analytics. Guest reward previews stay on your device and are not sent to us until you sign in
          and claim a match.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-ink">6. Usage Analytics &amp; Consent</h2>
        <p>
          We load Umami analytics only after you choose &quot;Allow analytics&quot; in the consent banner.
          If you decline, no analytics script runs in your browser. We store your choice in the
          dr_analytics_consent cookie so we remember it on future visits. Our lawful basis for analytics
          is your consent. You can change or withdraw your choice at any time with &quot;Cookie
          settings&quot; in the footer or by clearing site data in your browser.
        </p>
        <p>
          Umami is self-hosted on our own server. We keep aggregate reports such as monthly active users,
          page views and referrers. We do not sell this data or share it for advertising. Retro pages
          (/retro) use the same consent choice and send the same generalized page path.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-ink">7. Contact</h2>
        <p>
          For privacy questions or requests about your data, use the account tools above or contact the
          Doodle Relay operator through the support details on the site where you play.
        </p>
      </section>
    </div>
  );
}
