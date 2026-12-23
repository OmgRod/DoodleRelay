// Fuzzy answer matching for Score mode and Solo Endless (Levenshtein edit distance).
// Shared by the room actors and pages; no browser or Node APIs here.

export const SCORE_RULES = {
  fullPoints: 10,
  fullThreshold: 0.85,
  partialThreshold: 0.55,
};

const STOP_WORDS = new Set([
  "a", "an", "the", "of", "in", "on", "at", "to", "with", "and", "or", "for", "by",
  "from", "is", "are", "was", "were", "be", "being", "been", "it", "its", "this",
  "that", "while", "as", "into", "over", "under", "about", "his", "her", "their",
  "there", "here", "then", "than", "very", "some", "any", "out", "up", "down",
]);

export function normalizeForMatch(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(a|an|the)\s+/, "");
}

export function significantWords(value) {
  return normalizeForMatch(value)
    .split(" ")
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

export function levenshteinDistance(a, b) {
  const x = String(a ?? "");
  const y = String(b ?? "");
  if (x === y) return 0;
  if (!x.length) return y.length;
  if (!y.length) return x.length;
  let previous = new Array(y.length + 1);
  let current = new Array(y.length + 1);
  for (let j = 0; j <= y.length; j++) previous[j] = j;
  for (let i = 1; i <= x.length; i++) {
    current[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
    }
    const tmp = previous;
    previous = current;
    current = tmp;
  }
  return previous[y.length];
}

function wordSimilarity(a, b) {
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  const max = Math.max(a.length, b.length);
  if (!max) return 0;
  return Math.max(0, 1 - levenshteinDistance(a, b) / max);
}

/** 1 = exact match, 0 = completely different. */
export function textSimilarity(a, b) {
  const x = normalizeForMatch(a);
  const y = normalizeForMatch(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const max = Math.max(x.length, y.length);
  return Math.max(0, 1 - levenshteinDistance(x, y) / max);
}

/**
 * Score a guess against the expected answer.
 * - exact or close full sentence / most keywords matched: full points
 * - one or more key words matched (for example "llama" out of a long prompt):
 *   partial points scaled by how much of the answer was captured
 * - whole-string typo close enough: partial points scaled by similarity
 * - too far / no guess: 0
 */
export function scoreGuessMatch(expected, received) {
  const want = normalizeForMatch(expected);
  const got = normalizeForMatch(received);
  if (!want || !got || got === "no guess") {
    return { points: 0, similarity: 0, coverage: 0, tier: "none" };
  }
  const similarity = want === got ? 1 : textSimilarity(want, got);

  const expectedWords = [...new Set(significantWords(expected))];
  const guessWords = [...new Set(significantWords(received))];
  let matchedExpected = 0;
  let matchedGuess = 0;
  if (expectedWords.length && guessWords.length) {
    for (const word of expectedWords) {
      if (guessWords.some((guess) => wordSimilarity(word, guess) >= 0.65)) matchedExpected += 1;
    }
    for (const guess of guessWords) {
      if (expectedWords.some((word) => wordSimilarity(word, guess) >= 0.65)) matchedGuess += 1;
    }
  }
  const coverage = expectedWords.length ? matchedExpected / expectedWords.length : 0;
  const precision = guessWords.length ? matchedGuess / guessWords.length : 0;

  if (similarity >= SCORE_RULES.fullThreshold || (expectedWords.length > 0 && coverage >= 0.8 && precision >= 0.6)) {
    return { points: SCORE_RULES.fullPoints, similarity, coverage, tier: "full" };
  }

  let partialQuality = 0;
  if (matchedExpected > 0) {
    partialQuality = 0.4 + 0.45 * coverage * Math.max(0.5, precision);
  }
  if (similarity >= SCORE_RULES.partialThreshold) {
    partialQuality = Math.max(partialQuality, similarity);
  }
  if (partialQuality > 0) {
    const points = Math.max(1, Math.min(SCORE_RULES.fullPoints - 1, Math.round(SCORE_RULES.fullPoints * partialQuality)));
    return { points, similarity, coverage, tier: "partial" };
  }
  return { points: 0, similarity, coverage, tier: "none" };
}
