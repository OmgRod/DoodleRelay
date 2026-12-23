// Shared progression catalog: XP, levels, shop items and equipped cosmetics.
// Used by both the browser and the server (amounts are fixed here, never sent by clients).

export const REWARD_RATES = {
  match_complete: { xp: 100, points: 50, label: "Complete a match" },
  prompt: { xp: 25, points: 10, label: "Submitted a prompt" },
  drawing: { xp: 25, points: 10, label: "Submitted a drawing" },
  prompt_intact: { xp: 75, points: 40, label: "Prompt stayed intact" },
  vote: { xp: 50, points: 30, label: "End-of-round vote" },
  daily_first: { xp: 150, points: 100, label: "First match today" },
  solo_correct: { xp: 10, points: 5, label: "Solo guess" },
  solo_streak: { xp: 5, points: 3, label: "Solo streak bonus" },
};

export const SOLO_STREAK_CAP = 10;
export const SHOP_MAX_COUNTS = { prompts: 20, drawings: 60, promptIntact: 12, votes: 12 };
export const AFFILIATE_MAX = 5;
export const AFFILIATE_REWARD = { xp: 1000, points: 500 };

/** XP needed to reach a level. Level 1 starts at 0 XP. */
export function xpForLevel(level) {
  const n = Math.max(1, Math.trunc(Number(level) || 1));
  return Math.round((100 * (n - 1) * n) / 2);
}

export function levelForXp(xp) {
  const total = Math.max(0, Math.trunc(Number(xp) || 0));
  let level = 1;
  while (level < 100 && total >= xpForLevel(level + 1)) level += 1;
  return level;
}

export function levelProgress(xp) {
  const total = Math.max(0, Math.trunc(Number(xp) || 0));
  const level = levelForXp(total);
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const span = Math.max(1, next - floor);
  return {
    level,
    xp: total,
    floor,
    next,
    intoLevel: total - floor,
    needed: next - total,
    percent: Math.max(0, Math.min(100, Math.round(((total - floor) / span) * 100))),
  };
}

/** Point multiplier from milestone levels. */
export function pointMultiplierForXp(xp) {
  const level = levelForXp(xp);
  if (level >= 8) return 1.25;
  if (level >= 4) return 1.1;
  return 1;
}

export const DEFAULT_EQUIPPED = {
  theme: "light",
  brush: "default",
  frame: "none",
  title: null,
  emoji: "default",
  promptPack: "default",
};

export const THEMES = {
  light: { id: "theme-light", name: "Classic Light", category: "theme", kind: "theme", price: 0, source: "default" },
  dark: { id: "theme-dark", name: "Midnight Dark", category: "theme", kind: "theme", price: 250, source: "shop" },
  retro: { id: "theme-retro", name: "Retro Arcade", category: "theme", kind: "theme", price: 400, source: "shop" },
  pastel: { id: "theme-pastel", name: "Pastel Dream", category: "theme", kind: "theme", price: 350, source: "shop" },
  oled: { id: "theme-oled", name: "OLED Black", category: "theme", kind: "theme", price: 500, source: "shop" },
};

export const BRUSHES = {
  default: { id: "brush-default", name: "Classic Ink", category: "brush", kind: "brush", price: 0, source: "default", colors: ["#2C2249", "#FF488A", "#FF923E", "#FFCE48", "#2ED598", "#4298ED", "#A35BE0", "#FAFAFF"] },
  neon: { id: "brush-neon", name: "Neon Nights", category: "brush", kind: "brush", price: 300, source: "shop", colors: ["#00F5FF", "#FF00E5", "#39FF14", "#FFE600", "#FF5C00", "#8A5CFF", "#00FFA3", "#FFFFFF"] },
  rainbow: { id: "brush-rainbow", name: "Rainbow Pop", category: "brush", kind: "brush", price: 450, source: "shop", colors: ["#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#00C7BE", "#007AFF", "#5856D6", "#AF52DE"] },
  monochrome: { id: "brush-mono", name: "Monochrome Ink", category: "brush", kind: "brush", price: 250, source: "shop", colors: ["#111111", "#333333", "#555555", "#777777", "#999999", "#BBBBBB", "#DDDDDD", "#FFFFFF"] },
};

export const FRAMES = {
  none: { id: "frame-none", name: "No Frame", category: "frame", kind: "frame", price: 0, source: "default" },
  gold: { id: "frame-gold", name: "Gold Ring", category: "frame", kind: "frame", price: 400, source: "shop" },
  pulse: { id: "frame-pulse", name: "Pulse Frame", category: "frame", kind: "frame", price: 500, source: "shop" },
  aurora: { id: "frame-aurora", name: "Aurora Frame", category: "frame", kind: "frame", price: 0, source: "level", level: 6 },
  bronze: { id: "frame-bronze", name: "Bronze Prestige", category: "frame", kind: "frame", price: 0, source: "level", level: 3 },
  legend: { id: "frame-legend", name: "Legend Halo", category: "frame", kind: "frame", price: 0, source: "level", level: 10 },
};

export const TITLES = {
  title_doodle_chef: { id: "title_doodle_chef", name: "Doodle Chef", category: "title", kind: "title", price: 350, source: "shop" },
  title_chaos_artist: { id: "title_chaos_artist", name: "Chaos Artist", category: "title", kind: "title", price: 500, source: "shop" },
  title_prompt_wizard: { id: "title_prompt_wizard", name: "Prompt Wizard", category: "title", kind: "title", price: 450, source: "shop" },
  title_rising_star: { id: "title_rising_star", name: "Rising Star", category: "title", kind: "title", price: 0, source: "level", level: 2 },
  title_relay_legend: { id: "title_relay_legend", name: "Relay Legend", category: "title", kind: "title", price: 0, source: "level", level: 5 },
  title_doodle_deity: { id: "title_doodle_deity", name: "Doodle Deity", category: "title", kind: "title", price: 0, source: "level", level: 10 },
};

export const EMOJI_PACKS = {
  default: { id: "emoji-default", name: "Starter Pack", category: "emoji", kind: "emoji", price: 0, source: "default", emojis: ["😂", "🔥", "👏", "🤔", "😮", "❤️"] },
  party: { id: "emoji-party", name: "Party Pack", category: "emoji", kind: "emoji", price: 250, source: "shop", emojis: ["🎉", "🥳", "🍕", "🎨", "✨", "🕺"] },
  animals: { id: "emoji-animals", name: "Animal Pack", category: "emoji", kind: "emoji", price: 300, source: "shop", emojis: ["🐱", "🐶", "🦆", "🐸", "🦄", "🐢"] },
};

export const PROMPT_PACKS = {
  default: { id: "promptpack-default", name: "Classic Mix", category: "promptPack", kind: "promptPack", price: 0, source: "default" },
  gaming: { id: "promptpack-gaming", name: "Gaming Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  unhinged: { id: "promptpack-unhinged", name: "Unhinged Pack", category: "promptPack", kind: "promptPack", price: 300, source: "shop" },
  movies: { id: "promptpack-movies", name: "Movies Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  animals: { id: "promptpack-animals", name: "Animals Pack", category: "promptPack", kind: "promptPack", price: 300, source: "shop" },
};

export const LEVEL_UNLOCKS = [
  { level: 2, itemId: "title_rising_star", kind: "title", name: "Rising Star title" },
  { level: 3, itemId: "frame-bronze", kind: "frame", name: "Bronze Prestige frame" },
  { level: 4, itemId: null, kind: "perk", name: "+10% Points from matches" },
  { level: 5, itemId: "title_relay_legend", kind: "title", name: "Relay Legend title" },
  { level: 6, itemId: "frame-aurora", kind: "frame", name: "Aurora Frame" },
  { level: 8, itemId: null, kind: "perk", name: "+25% Points from matches" },
  { level: 10, itemId: "title_doodle_deity", kind: "title", name: "Doodle Deity title" },
  { level: 10, itemId: "frame-legend", kind: "frame", name: "Legend Halo frame" },
];

export const CATEGORY_LABELS = {
  theme: "Themes",
  brush: "Brush palettes",
  frame: "Avatar frames",
  title: "Custom titles",
  emoji: "Emoji packs",
  promptPack: "Prompt packs",
};

/** Every buyable or unlockable item in one map, keyed by its stored id. */
export const ALL_ITEMS = (() => {
  const out = {};
  for (const group of [THEMES, BRUSHES, FRAMES, TITLES, EMOJI_PACKS, PROMPT_PACKS]) {
    for (const item of Object.values(group)) out[item.id] = item;
  }
  return out;
})();

export const SHOP_ITEMS = Object.values(ALL_ITEMS).filter((item) => item.source === "shop");

/** Convert a catalog key (e.g. "dark", "neon") to its stored item id. */
export function itemIdFor(group, key) {
  const map = { theme: THEMES, brush: BRUSHES, frame: FRAMES, emoji: EMOJI_PACKS, promptPack: PROMPT_PACKS };
  if (group === "title") {
    if (!key) return null;
    return TITLES[key] ? key : TITLES[Object.keys(TITLES).find((k) => TITLES[k].id === key)]?.id || null;
  }
  const entry = (map[group] || {})[key];
  if (entry) return entry.id;
  return Object.values(map[group] || {}).find((it) => it.id === key)?.id || null;
}

/** Catalog key from an equipped stored item id or catalog key. */
export function keyFromItemId(group, id) {
  if (group === "title") {
    if (!id) return null;
    if (TITLES[id]) return id;
    return Object.values(TITLES).find((item) => item.id === id)?.id || null;
  }
  const map = { theme: THEMES, brush: BRUSHES, frame: FRAMES, emoji: EMOJI_PACKS, promptPack: PROMPT_PACKS };
  const entries = map[group] || {};
  const fallback = DEFAULT_EQUIPPED[group] || "default";
  if (!id) return fallback;
  // Older rows store the catalog key (for example "light"); newer rows store the item id.
  if (entries[id]) return id;
  for (const [key, item] of Object.entries(entries)) {
    if (item.id === id) return key;
  }
  return fallback;
}

export function isUnlockedByLevel(item, xp) {
  return item.source === "level" && levelForXp(xp) >= (item.level || 1);
}

export function isItemOwned(item, xp, ownedIds) {
  if (!item) return false;
  if (item.source === "default") return true;
  if (isUnlockedByLevel(item, xp)) return true;
  return ownedIds instanceof Set ? ownedIds.has(item.id) : (ownedIds || []).includes(item.id);
}

export function levelUnlockItems(xp) {
  return LEVEL_UNLOCKS.filter((u) => levelForXp(xp) >= u.level);
}

export function pointMultiplier(xp) {
  return pointMultiplierForXp(xp);
}

export function normalizeEquipped(user) {
  // Accept both a raw database user and the client user shape returned by /me.
  const equipped = user?.equipped || {};
  return {
    theme: keyFromItemId("theme", user?.equippedTheme ?? equipped.theme),
    brush: keyFromItemId("brush", user?.equippedBrush ?? equipped.brush),
    frame: keyFromItemId("frame", user?.equippedFrame ?? equipped.frame),
    title: keyFromItemId("title", user?.equippedTitle ?? equipped.title),
    emoji: keyFromItemId("emoji", user?.equippedEmojis ?? equipped.emoji),
    promptPack: keyFromItemId("promptPack", user?.equippedPromptPack ?? equipped.promptPack),
  };
}

export function themeFor(themeKey) {
  return THEMES[themeKey] || THEMES.light;
}

export function brushFor(brushKey) {
  return BRUSHES[brushKey] || BRUSHES.default;
}

export function emojiPackFor(key) {
  return EMOJI_PACKS[key] || EMOJI_PACKS.default;
}

export function frameFor(key) {
  return FRAMES[key] || FRAMES.none;
}

export function titleName(itemId) {
  return TITLES[itemId]?.name || null;
}

export function frameClass(frameKey) {
  return (
    {
      gold: "ring-2 ring-amber-400",
      pulse: "ring-2 ring-fuchsia-500 animate-pulse",
      bronze: "ring-2 ring-amber-700",
      aurora: "ring-2 ring-teal-400",
      legend: "ring-2 ring-berry",
    }[frameKey] || ""
  );
}

export function computeRewardBreakdown(counts, { dailyFirst = false, multiplier = 1, crowns = 0, scorePoints = 0 } = {}) {
  const safe = (value, max) => Math.max(0, Math.min(max, Math.trunc(Number(value) || 0)));
  const rows = [];
  const add = (key, count = 1) => {
    const rate = REWARD_RATES[key];
    if (!rate || count <= 0) return;
    rows.push({ key, count, xp: rate.xp * count, points: rate.points * count, label: rate.label });
  };
  add("match_complete", 1);
  add("prompt", safe(counts?.prompts, SHOP_MAX_COUNTS.prompts));
  add("drawing", safe(counts?.drawings, SHOP_MAX_COUNTS.drawings));
  add("prompt_intact", safe(counts?.promptIntact, SHOP_MAX_COUNTS.promptIntact));
  add("vote", safe(counts?.votes, SHOP_MAX_COUNTS.votes));
  if (dailyFirst) add("daily_first", 1);
  const gamePoints = Math.max(0, Math.min(1000, Math.trunc(Number(scorePoints) || 0)));
  if (gamePoints > 0) {
    rows.push({ key: "score_points", count: gamePoints, xp: 0, points: gamePoints, label: "Score mode points" });
  }
  let xp = rows.reduce((sum, row) => sum + row.xp, 0);
  let points =
    Math.round(rows.reduce((sum, row) => sum + (row.key === "score_points" ? 0 : row.points), 0) * multiplier) +
    gamePoints;
  return { rows, xp, points, crowns: Math.max(0, Math.trunc(Number(crowns) || 0)) };
}

export function themeClass(themeKey) {
  return ["dark", "retro", "pastel", "oled"].includes(themeKey) ? themeKey : "light";
}

/** Apply a theme to the document root and remember it for the next page load. */
export function applyTheme(themeKey) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const key = ["light", "dark", "retro", "pastel", "oled"].includes(themeKey) ? themeKey : "light";
  root.classList.remove("dark", "theme-retro", "theme-pastel", "theme-oled");
  // OLED is a dark surface theme, so it needs the dark utility overrides too.
  if (key === "dark" || key === "oled") root.classList.add("dark");
  if (key === "retro" || key === "pastel" || key === "oled") root.classList.add(`theme-${key}`);
  try {
    window.localStorage.setItem("doodlerelay_theme", key);
  } catch { /* ignore */ }
}
