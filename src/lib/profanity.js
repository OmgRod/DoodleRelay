// src/lib/profanity.js
// Simple swear filter shared by the browser and the server.

const BANNED_WORDS = [
  "arse", "arsehole", "ass", "asshole", "asshat", "asswipe",
  "bastard", "bitch", "bitchy", "bollocks", "bullshit", "bugger",
  "chink", "cock", "cocksucker", "coon", "crap", "crappy", "cunt",
  "damn", "dick", "dickhead", "douche", "douchebag", "dyke",
  "fag", "faggot", "fuck", "fucker", "fuckface", "fuckhead",
  "hell", "jackass", "kike",
  "motherfuck", "motherfucker",
  "nigga", "nigger", "niglet",
  "paki", "piss", "pissy", "prick", "pussy",
  "retard", "retarded",
  "shit", "shithead", "shithole", "shitty", "slut", "spastic",
  "tits", "twat", "wank", "wanker", "whore", "wog",
];

// Short words where adding suffixes would create false positives (for example "spices").
const EXACT_WORDS = new Set(["spic"]);

const TOKEN_RE = /[a-z0-9@$!|+]+/gi;

const LEET = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s",
  "6": "g", "7": "t", "8": "b", "9": "g",
  "@": "a", "$": "s", "!": "i", "|": "i", "+": "t",
};

function buildPattern(word) {
  const body = [...word].map((ch) => ch + "+").join("");
  return new RegExp(`^${body}(?:s|es|ed|ing|er|ers|in|ies|ish)?$`);
}

const BANNED_PATTERNS = BANNED_WORDS.map(buildPattern);

function normalizeToken(raw) {
  let out = "";
  for (const ch of String(raw).toLowerCase()) out += LEET[ch] || ch;
  return out.replace(/[^a-z]/g, "");
}

function tokenHasProfanity(raw) {
  const token = normalizeToken(raw);
  if (!token) return false;
  if (EXACT_WORDS.has(token)) return true;
  return BANNED_PATTERNS.some((re) => re.test(token));
}

function findSpacedRun(matches) {
  let run = "";
  for (const match of matches) {
    if (match.length === 1) {
      run += match;
    } else {
      if (run.length >= 3 && tokenHasProfanity(run)) return true;
      run = "";
    }
  }
  return run.length >= 3 && tokenHasProfanity(run);
}

export function hasProfanity(text) {
  const value = String(text || "");
  if (!value.trim()) return false;
  const matches = value.match(TOKEN_RE) || [];
  for (const match of matches) {
    if (tokenHasProfanity(match)) return true;
  }
  return findSpacedRun(matches);
}

/** Replaces swear words with stars, keeping the original length and layout. */
export function maskProfanity(text) {
  const value = String(text || "");
  if (!hasProfanity(value)) return value;

  let out = value.replace(TOKEN_RE, (match) => {
    if (!tokenHasProfanity(match)) return match;
    return match[0] + "*".repeat(Math.max(1, match.length - 1));
  });

  if (!hasProfanity(out)) return out;

  // Spaced-out attempts such as "f u c k": mask each single letter in the run.
  const parts = out.split(/(\s+)/);
  let i = 0;
  while (i < parts.length) {
    if (parts[i] && parts[i].length === 1 && /[a-z0-9@$!|+]/i.test(parts[i])) {
      let j = i;
      let run = "";
      while (j < parts.length) {
        const part = parts[j];
        if (part && part.length === 1 && /[a-z0-9@$!|+]/i.test(part)) {
          run += part;
          j++;
        } else if (part && /^\s+$/.test(part)) {
          j++;
        } else {
          break;
        }
      }
      if (run.length >= 3 && tokenHasProfanity(run)) {
        for (let k = i; k < j; k++) {
          if (parts[k] && parts[k].length === 1 && /[a-z0-9@$!|+]/i.test(parts[k])) {
            parts[k] = "*";
          }
        }
      }
      i = j;
    } else {
      i++;
    }
  }
  return parts.join("");
}
