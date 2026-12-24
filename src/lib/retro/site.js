// Server renderer for the retro ES5 website pages under /retro/*.
// Each page is one HTML document with inline ES5 CSS and JS so old browsers
// (Nintendo 3DS, old mobile browsers) need no bundler or modern syntax.

import { SITE_CLIENT } from "./site-client.js";

const UMAMI_WEBSITE_ID = import.meta.env.VITE_UMAMI_WEBSITE_ID || "";
import {
  AFFILIATE_MAX,
  AFFILIATE_REWARD,
  LEVEL_UNLOCKS,
  SHOP_ITEMS,
  THEMES,
  BRUSHES,
  FRAMES,
  TITLES,
  EMOJI_PACKS,
  PROMPT_PACKS,
  CATEGORY_LABELS,
} from "../progression.js";

const SITE_CSS = `
html,body{margin:0;padding:0;background:#FAFAFF;color:#2C2249;font-family:Arial,Helvetica,sans-serif;font-size:12px;-webkit-text-size-adjust:none}
a{color:#2C2249}
.wrap{width:100%;max-width:640px;margin:0 auto;padding:8px;box-sizing:border-box}
.topbar{background:#2C2249;color:#FAFAFF;padding:6px 8px;overflow:hidden}
.topbar .brand{float:left;font-size:14px;font-weight:bold;color:#FAFAFF;text-decoration:none}
.topbar .who{float:right;font-size:10px;line-height:16px}
.topbar .who a{color:#FAFAFF;margin-left:6px;text-decoration:underline}
.nav{background:#E7E4F2;border-bottom:1px solid #D6D0E8;padding:5px 8px;line-height:22px}
.nav a{display:inline-block;font-size:11px;font-weight:bold;text-decoration:none;color:#2C2249;padding:3px 7px;margin:0 3px 3px 0;background:#FAFAFF;border:1px solid #D6D0E8}
.nav a.on{background:#FF488A;color:#FFFFFF;border-color:#FF488A}
.clear{clear:both;height:0;font-size:0;line-height:0}
h1{font-size:18px;margin:10px 0 4px 0;line-height:1.2}
h2{font-size:14px;margin:14px 0 5px 0}
h3{font-size:13px;margin:10px 0 4px 0}
p{margin:0 0 8px 0;line-height:1.45}
.muted{opacity:0.6}
.small{font-size:10px}
.card{background:#FFFFFF;border:1px solid #D6D0E8;padding:8px;margin:0 0 8px 0}
.label{font-size:10px;font-weight:bold;letter-spacing:1px;opacity:0.55;margin-bottom:4px}
.field{display:block;width:100%;font-size:14px;padding:6px 7px;border:1px solid #2C2249;background:#FFFFFF;color:#2C2249;margin:0 0 6px 0;box-sizing:border-box}
select.field{font-size:12px}
.btn{display:inline-block;padding:7px 12px;border:0;background:#2C2249;color:#FAFAFF;font-family:inherit;font-size:12px;font-weight:bold;margin:0 4px 5px 0;cursor:pointer;text-decoration:none}
.btn.alt{background:#E7E4F2;color:#2C2249;border:1px solid #D6D0E8}
.btn.go{background:#FF488A;color:#FFFFFF}
.btn.off{background:#C9C3DC}
.btn.sm{padding:4px 8px;font-size:10px}
.btn.full{display:block;width:100%;box-sizing:border-box}
.mini{display:inline-block;padding:3px 7px;border:0;background:#E7E4F2;color:#2C2249;font-family:inherit;font-size:11px;font-weight:bold;margin:0 3px 3px 0;cursor:pointer;text-decoration:none}
.mini.on,.mini.go{background:#FF488A;color:#FFFFFF}
.mini.off{background:#F4F2FA;color:#A9A3BC}
.msg{background:#FFF4E8;border:1px solid #FFCE48;padding:6px 8px;margin:0 0 8px 0;font-size:12px;font-weight:bold}
.msg.err{background:#FFE9EF;border-color:#FF488A}
.msg.ok{background:#E8FBF3;border-color:#2ED598}
.board{display:block;margin:0 auto;background:#FFFFFF;border:1px solid #2C2249;max-width:100%}
.row{overflow:hidden;margin-bottom:3px}
.item{display:inline-block;float:none;width:48%;margin:0 1% 8px 0;background:#FFFFFF;border:1px solid #D6D0E8;padding:5px;box-sizing:border-box;vertical-align:top}
.item.wide{width:98%}
.item .title{font-size:11px;font-weight:bold;word-wrap:break-word}
.item .by{font-size:10px;opacity:0.6;word-wrap:break-word}
.pill{display:inline-block;background:#E7E4F2;padding:2px 6px;margin:0 3px 3px 0;font-size:10px;font-weight:bold}
.pill.gold{background:#FFCE48}
.pill.pink{background:#FF488A;color:#FFFFFF}
.tabs{overflow:hidden;margin:6px 0 8px 0}
.tabs a{float:left;padding:4px 8px;margin:0 4px 4px 0;font-size:11px;font-weight:bold;text-decoration:none;background:#FFFFFF;border:1px solid #D6D0E8}
.tabs a.on{background:#2C2249;color:#FAFAFF;border-color:#2C2249}
.tab:after{content:"";display:block;clear:both}
.progress{height:10px;background:#E7E4F2;border:1px solid #D6D0E8;margin:4px 0}
.progress div{height:10px;background:#FF488A}
.table{width:100%;border-collapse:collapse}
.table td,.table th{border-bottom:1px solid #E7E4F2;padding:4px 2px;text-align:left;font-size:11px;vertical-align:top}
.foot{font-size:10px;opacity:0.6;padding:10px 0;text-align:center}
.foot a{color:#2C2249;margin:0 4px}
.stat{float:left;width:48%;margin:0 2% 6px 0;background:#F4F2FA;padding:6px;box-sizing:border-box}
.stat b{display:block;font-size:16px}
.doodle-canvas{display:block;width:100%;height:auto;max-width:100%;box-sizing:border-box;background:#FFFFFF;border:1px solid #2C2249}
.star{color:#FFCE48}
#consentBanner{display:none;position:fixed;left:0;right:0;bottom:0;background:#2C2249;color:#FAFAFF;padding:8px;font-size:11px;line-height:1.45;z-index:99}
#consentBanner a{color:#FFCE48}
#consentBanner .mini{margin-top:4px}
`;

function escHtml(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const NAV_LINKS = [
  ["/retro", "Play", "home"],
  ["/retro/explore", "Explore", "explore"],
  ["/retro/solo", "Solo", "solo"],
  ["/retro/shop", "Shop", "shop"],
  ["/retro/account", "Account", "account"],
];

function navHtml(active) {
  let html = '<div class="nav">';
  for (const [href, label, key] of NAV_LINKS) {
    html += `<a href="${href}"${active === key ? ' class="on"' : ""}>${label}</a>`;
  }
  html += '<div class="clear"></div></div>';
  return html;
}

function shell({ title, active, body, boot }) {
  const json = JSON.stringify(boot || {}).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=320">
<title>${escHtml(title)} - Doodle Relay Retro</title>
<style>${SITE_CSS}</style>
</head>
<body>
<div class="topbar">
  <a class="brand" href="/retro">Doodle Relay</a>
  <span class="who" id="who"><a href="/retro/login">Sign in</a><a href="/retro/register">Register</a></span>
  <div class="clear"></div>
</div>
${navHtml(active)}
<div class="wrap">
<div id="msg"></div>
<div id="view">${body || "Loading..."}</div>
<div class="foot">
  <a href="/retro">Play</a><a href="/retro/privacy">Privacy</a><a href="/retro/terms">Terms</a>
  <div class="clear"></div>
</div>
</div>
<div id="consentBanner">
  <span>We use privacy-friendly Umami analytics to count visits and active players. <a href="/retro/privacy">Privacy Policy</a></span>
  <div><button id="consentAllow" class="mini go">Allow analytics</button><button id="consentDeny" class="mini">Decline</button></div>
</div>
<script>window.__RETRO_SITE__ = ${json};</script>
<script>${SITE_CLIENT}</script>
</body>
</html>`;
}

const LEGAL_TERMS = `
<h1>Terms of Service</h1>
<p class="small muted">Doodle Relay retro edition</p>
<h2>1. Acceptance of Terms</h2>
<p>By accessing or playing Doodle Relay, you agree to be bound by these Terms of Service. If you do not agree, please do not use the service.</p>
<h2>2. Acceptable Use</h2>
<p>You agree not to submit illegal, harassing, hateful, or abusive content in prompts, guesses, drawings, names, titles or chat, and not to disrupt rooms, servers, or other players. You also agree not to cheat, manipulate votes or scores, exploit bugs, or use bots or alternate accounts to farm rewards.</p>
<h2>3. User Content</h2>
<p>You retain ownership of the doodles and prompts you create. By playing, you grant Doodle Relay a license to display your doodles within game rooms and, if your profile settings allow, on your public profile and in shareable chain images exported from the game.</p>
<h2>4. Accounts &amp; Termination</h2>
<p>You are responsible for safeguarding your account credentials. We may suspend or terminate accounts that violate these terms, including accounts that abuse rewards, referrals, or the Points Shop.</p>
<h2>5. XP, Points, Crowns &amp; Points Shop</h2>
<p>XP, levels, Points, crowns and shop items are virtual game rewards. They have no cash value, cannot be exchanged for money, and are not transferable between accounts. Points can be earned by playing matches, Score mode, Solo Endless and the affiliate program, and spent on cosmetic items such as themes, brush palettes, avatar frames, titles, emoji packs and prompt packs. Level-unlocked items are marked off sale and are granted only by reaching the required level.</p>
<p>We may adjust reward rates, shop prices, item availability, level milestones or Point balances gained from bugs or abuse at any time. Purchases with Points are final and grant a license to use the cosmetic item on your account while the service runs.</p>
<h2>6. Affiliate Program</h2>
<p>All signed-in players can share their affiliate signup link. When a new player signs up through a link and verifies their email, both the referrer and the new player receive a welcome bonus of ${AFFILIATE_REWARD.xp} XP and ${AFFILIATE_REWARD.points} Points, added automatically to their accounts. Each account can be rewarded for at most ${AFFILIATE_MAX} successful referrals.</p>
<p>Self-referrals, fake signups, duplicate accounts, alt accounts, and accounts created mainly to farm the bonus are not allowed and do not earn rewards. For example, a signup that uses the same email or appears to come from the same network as the referrer may be rejected. We may reject or reverse rewards and limit or remove access to the affiliate program if we detect abuse. The program is a free bonus feature and can be changed or stopped at any time.</p>
<h2>7. Game Modes &amp; Matching</h2>
<p>Score mode and Solo Endless use fuzzy answer matching to award full or partial points for close guesses. Bots guess from drawings only and do not receive hidden prompt information. Scores and results are calculated by the game server and may be adjusted if a match is affected by a bug or abuse.</p>
<h2>8. Service Availability &amp; Changes</h2>
<p>Doodle Relay is provided as-is, without warranties. Rooms, saved doodles, progression and rewards may be reset or interrupted for maintenance, updates, or technical issues. If we change these terms or our Privacy Policy, we will record the exact version date and ask signed-in users to review and accept the current versions before they continue using Doodle Relay. If you do not agree to the updated policies, you can decline and delete your account. See our Privacy Policy for how we handle personal data.</p>
`;

const LEGAL_PRIVACY = `
<h1>Privacy Policy</h1>
<p class="small muted">Doodle Relay retro edition</p>
<h2>1. Information We Collect</h2>
<p>When you create an account or sign in with Google, GitHub, or Discord, we store your email address, display name, linked OAuth provider ID, and the doodles and game records you create. We also store your follows, likes, notifications, and room invites, and a record of rooms you join so we can remove inactive rooms and abusive connections.</p>
<p>For accounts and progression we store your XP, level, Points balance, crowns, owned and equipped shop items (themes, brushes, avatar frames, titles, emoji packs and prompt packs), and a breakdown of match rewards so rewards are granted once per match. We also store your game settings and in-room actions such as votes, reactions, prompts and guesses so the game can run.</p>
<p>When you accept our Terms of Service and Privacy Policy, we store which version of each policy you accepted. This lets us show the right notice when a policy changes and keep a record of your agreement.</p>
<p>For the affiliate program we store your personal invite code, a record of which accounts signed up through your link, and the reward status for each referral. To reduce alt accounts and abuse, we also store a salted one-way hash of the IP address used when an account registers. We do not store that IP address in plain text for this check, and we do not share it with other players.</p>
<p>With your consent, we also collect general usage analytics with our self-hosted Umami instance. This can include the page path (with player and doodle IDs replaced by placeholders such as /u/:id and /doodle/:id), referrer, time of visit, browser and operating system type, device type, screen size, language, and approximate country from your IP address. We use it to count visits, monthly active users and popular pages. We do not use it for advertising, and we do not build personal profiles from it.</p>
<h2>2. How We Use Information</h2>
<p>We use your information solely to operate Doodle Relay, authenticate your sessions, and display your profile, doodles, level and game stats according to your privacy settings. We send notifications when someone follows you, becomes friends with you, invites you to a room, or likes your doodle.</p>
<p>Your XP, level, Points, crowns and equipped cosmetics are used to run the progression and Points Shop features. Score mode points are added to your account Points. When you claim match rewards, we record the claim to prevent duplicate rewards.</p>
<p>Affiliate codes and referral records are used to apply the invite bonus to both the referrer and the new verified account, enforce the limit of five rewarded friends per account, and reject self-referrals or alt accounts. Your invite code appears in your affiliate signup link. A referrer can see the display name and reward status of people who used their link.</p>
<h2>3. Bot Training on Public Doodles</h2>
<p>Public doodles that appear on your public profile are used to train the bots that create doodles and suggest prompts on Doodle Relay. A doodle is included only when it is marked Public, is not hidden, is shown on your public profile, and your profile is Public. We train a lightweight model on our AI server when the server starts and refresh it about once a week using the current list of public doodles.</p>
<p>If you make a doodle Private or Unlisted, hide it, turn off &quot;Show my doodles on my public profile&quot;, set your profile to Private, or delete it, it is left out of the next weekly training run. Do not mark a doodle Public if you do not want it used to train the bots.</p>
<h2>4. Privacy Controls &amp; Deletion</h2>
<p>You can set your profile to Public, Friends only (players who follow each other), or Private, and choose which doodles are Public, Unlisted, or Private at any time from your Account Settings page. Your &quot;Show my game stats on my public profile&quot; setting also controls whether your level, XP, Points, crowns, games played and rounds are shown on your public profile. Your &quot;Show my doodles on my public profile&quot; setting controls your public doodle list.</p>
<p>You can also turn off like notifications. When this is off, your likes are private: liking a doodle does not send a notification to its creator. Your list of liked doodles is always visible only to you.</p>
<p>You can unlink OAuth providers, delete single doodles or all your doodles, or delete your account and its data at any time from your Account Settings page. Deleting your account also removes your referrals, unlocks, match reward records and affiliate records linked to that account, except where we must keep limited records to prevent abuse or meet legal obligations.</p>
<h2>5. Cookies &amp; Local Storage</h2>
<p>We use a session cookie to keep you signed in on the retro client, local storage for preferences such as your saved guest name and guest reward preview, and a first-party consent cookie (dr_analytics_consent) to remember whether you allowed analytics. Guest reward previews stay on your device and are not sent to us until you sign in and claim a match.</p>
<h2>6. Usage Analytics &amp; Consent</h2>
<p>We load Umami analytics only after you choose &quot;Allow analytics&quot; in the consent banner. If you decline, no analytics script runs in your browser. We store your choice in the dr_analytics_consent cookie so we remember it on future visits. Our lawful basis for analytics is your consent. You can change or withdraw your choice at any time with &quot;Cookie settings&quot; in the footer of the main site or by clearing site data in your browser.</p>
<p>Umami is self-hosted on our own server. We keep aggregate reports such as monthly active users, page views and referrers. We do not sell this data or share it for advertising. Retro pages use the same consent choice and send the same generalized page path.</p>
<h2>7. Contact</h2>
<p>For privacy questions or requests about your data, use the account tools above or contact the Doodle Relay operator through the support details on the site where you play.</p>
`;

function resolvePage(pathname) {
  let sub = String(pathname || "/retro").replace(/^\/retro\/?/, "");
  sub = sub.replace(/\/+$/, "");
  const parts = sub ? sub.split("/") : [];
  const first = parts[0] || "";
  if (!first) return { page: "home", params: {} };
  if (first === "explore") return { page: "explore", params: {} };
  if (first === "solo") return { page: "solo", params: {} };
  if (first === "shop") return { page: "shop", params: {} };
  if (first === "doodle") return { page: "doodle", params: { id: decodeURIComponent(parts[1] || "") } };
  if (first === "u") return { page: "profile", params: { id: decodeURIComponent(parts[1] || "") } };
  if (first === "account") return { page: "account", params: { tab: parts[1] || "" } };
  if (first === "admin") return { page: "admin", params: { section: parts[1] || "" } };
  if (first === "login") return { page: "login", params: {} };
  if (first === "register") return { page: "register", params: {} };
  if (first === "forgot-password") return { page: "forgot", params: {} };
  if (first === "reset-password") return { page: "reset", params: {} };
  if (first === "mfa") return { page: "mfa", params: {} };
  if (first === "privacy") return { page: "privacy", params: {} };
  if (first === "terms") return { page: "terms", params: {} };
  return { page: "notfound", params: {} };
}

function shopCatalog() {
  const group = (obj) => Object.keys(obj).map((key) => obj[key]);
  const catalog = {
    theme: group(THEMES),
    brush: group(BRUSHES),
    frame: group(FRAMES),
    title: group(TITLES),
    emoji: group(EMOJI_PACKS),
    promptPack: group(PROMPT_PACKS),
  };
  return {
    catalog,
    categories: Object.keys(CATEGORY_LABELS).map((key) => ({ key, label: CATEGORY_LABELS[key] })),
    shopItems: SHOP_ITEMS.map((item) => item.id),
    levelUnlocks: LEVEL_UNLOCKS,
    affiliate: { max: AFFILIATE_MAX, reward: AFFILIATE_REWARD },
  };
}

export function renderRetroSite({ path, search, origin }) {
  const pathname = path || "/retro";
  const query = String(search || "").replace(/^\?/, "");
  const { page, params } = resolvePage(pathname);
  const titleMap = {
    home: "Play",
    explore: "Explore Doodles",
    doodle: "Doodle Replay",
    profile: "Player Profile",
    solo: "Solo Endless",
    shop: "Points Shop",
    account: "Your Account",
    admin: "Admin",
    login: "Sign in",
    register: "Create account",
    forgot: "Forgot password",
    reset: "Reset password",
    mfa: "Two-factor authentication",
    privacy: "Privacy Policy",
    terms: "Terms of Service",
    notfound: "Not found",
  };
  const activeMap = { home: "home", explore: "explore", doodle: "explore", profile: "explore", solo: "solo", shop: "shop", account: "account", admin: "account" };
  const boot = {
    page,
    params,
    path: pathname,
    search: query,
    origin: origin || "",
    umami: UMAMI_WEBSITE_ID,
  };
  if (page === "shop") boot.shop = shopCatalog();

  let body = "Loading...";
  if (page === "privacy" || page === "terms") {
    body = `<div class="card">${page === "privacy" ? LEGAL_PRIVACY : LEGAL_TERMS}</div>`;
  } else if (page === "home") {
    body = `
<h1>Doodle Relay</h1>
<p>Telephone, but with drawings. Watch the retro edition run in plain ES5.</p>
<div class="card">
  <div class="label">Start a game</div>
  <a id="createBtn" class="btn full" href="#">Create a room</a>
  <a class="btn alt full" href="/retro/quick">Quick Join</a>
</div>
<div class="card">
  <div class="label">Join with a room code</div>
  <input id="codeInput" class="field" type="text" maxlength="12" value="" />
  <a id="codeBtn" class="btn alt full" href="#">Join a room</a>
</div>
<div class="card">
  <div class="label">More</div>
  <a class="mini" href="/retro/explore">Explore doodles</a>
  <a class="mini" href="/retro/solo">Solo Endless</a>
  <a class="mini" href="/retro/shop">Points Shop</a>
  <a class="mini" href="/retro/account">Account</a>
  <div class="clear"></div>
  <p class="small muted">Guests can play instantly. Signing in unlocks XP, Points, saved doodles, themes and shop rewards. Sign in works with a session cookie on old browsers.</p>
</div>`;
  } else if (page === "notfound") {
    body = '<div class="card"><h1>Page not found</h1><p><a class="btn" href="/retro">Back to the game</a></p></div>';
  } else if (page === "doodle" && !params.id) {
    body = '<div class="card"><h1>Doodle not found</h1><p><a class="btn" href="/retro/explore">Explore doodles</a></p></div>';
  } else if (page === "profile" && !params.id) {
    body = '<div class="card"><h1>Player not found</h1><p><a class="btn" href="/retro/explore">Explore players</a></p></div>';
  }

  return shell({
    title: titleMap[page] || "Doodle Relay",
    active: activeMap[page] || "",
    body,
    boot,
  });
}
