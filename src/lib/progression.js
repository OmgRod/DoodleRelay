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
export const MAX_LEVEL = 100;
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
  while (level < MAX_LEVEL && total >= xpForLevel(level + 1)) level += 1;
  return level;
}

export function levelProgress(xp) {
  const total = Math.max(0, Math.trunc(Number(xp) || 0));
  const level = levelForXp(total);
  const floor = xpForLevel(level);
  if (level >= MAX_LEVEL) {
    return {
      level: MAX_LEVEL,
      xp: total,
      floor,
      next: null,
      intoLevel: total - floor,
      needed: 0,
      percent: 100,
      maxLevel: true,
    };
  }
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
    maxLevel: false,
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
  sunset: { id: "theme-sunset", name: "Sunset Glow", category: "theme", kind: "theme", price: 600, source: "shop", preview: ["#FFF4E8", "#4A2238", "#FF6B5E"] },
  forest: { id: "theme-forest", name: "Forest Whisper", category: "theme", kind: "theme", price: 650, source: "shop", preview: ["#F1F9F3", "#173A2A", "#2F9E6B"] },
  ocean: { id: "theme-ocean", name: "Ocean Breeze", category: "theme", kind: "theme", price: 700, source: "shop", preview: ["#EFF7FF", "#0F2F4E", "#2F80ED"] },
  candy: { id: "theme-candy", name: "Cotton Candy", category: "theme", kind: "theme", price: 550, source: "shop", preview: ["#FFF0F8", "#54264B", "#FF6FB5"] },
  midnight: { id: "theme-midnight", name: "Midnight Indigo", category: "theme", kind: "theme", price: 0, source: "level", level: 12, preview: ["#0F0D1E", "#E8E3FF", "#8A7CFF"] },
  royal: { id: "theme-royal", name: "Royal Velvet", category: "theme", kind: "theme", price: 0, source: "level", level: 25, preview: ["#1B1024", "#F7E9FF", "#C084FC"] },
  cyber: { id: "theme-cyber", name: "Cyber Grid", category: "theme", kind: "theme", price: 0, source: "level", level: 36, preview: ["#051015", "#E6FFF8", "#00F5D4"] },
  aurora: { id: "theme-aurora", name: "Aurora Dream", category: "theme", kind: "theme", price: 0, source: "level", level: 45, preview: ["#08161A", "#E8FFF9", "#4ADE80"] },
};

export const BRUSHES = {
  default: { id: "brush-default", name: "Classic Ink", category: "brush", kind: "brush", price: 0, source: "default", colors: ["#2C2249", "#FF488A", "#FF923E", "#FFCE48", "#2ED598", "#4298ED", "#A35BE0", "#FAFAFF"] },
  neon: { id: "brush-neon", name: "Neon Nights", category: "brush", kind: "brush", price: 300, source: "shop", colors: ["#00F5FF", "#FF00E5", "#39FF14", "#FFE600", "#FF5C00", "#8A5CFF", "#00FFA3", "#FFFFFF"] },
  rainbow: { id: "brush-rainbow", name: "Rainbow Pop", category: "brush", kind: "brush", price: 450, source: "shop", colors: ["#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#00C7BE", "#007AFF", "#5856D6", "#AF52DE"] },
  monochrome: { id: "brush-mono", name: "Monochrome Ink", category: "brush", kind: "brush", price: 250, source: "shop", colors: ["#111111", "#333333", "#555555", "#777777", "#999999", "#BBBBBB", "#DDDDDD", "#FFFFFF"] },
  sunset: { id: "brush-sunset", name: "Sunset Sorbet", category: "brush", kind: "brush", price: 350, source: "shop", colors: ["#FF6B5E", "#FF9F43", "#FFD166", "#F78FB3", "#B86BFF", "#5B4B8A", "#FFF1E6", "#3A2238"] },
  ocean: { id: "brush-ocean", name: "Deep Ocean", category: "brush", kind: "brush", price: 400, source: "shop", colors: ["#00B4D8", "#0077B6", "#03045E", "#90E0EF", "#48CAE4", "#00F5D4", "#CAF0F8", "#023E8A"] },
  candy: { id: "brush-candy", name: "Candy Shop", category: "brush", kind: "brush", price: 350, source: "shop", colors: ["#FF6FB5", "#FFB3D9", "#FFE066", "#A78BFA", "#7DD3FC", "#86EFAC", "#FDE68A", "#FFF1F8"] },
  pastel: { id: "brush-pastel", name: "Pastel Cloud", category: "brush", kind: "brush", price: 400, source: "shop", colors: ["#FFB5C2", "#FFD6A5", "#FDFFB6", "#CAFFBF", "#9BF6FF", "#A0C4FF", "#BDB2FF", "#FFC6FF"] },
  forest: { id: "brush-forest", name: "Forest Trail", category: "brush", kind: "brush", price: 350, source: "shop", colors: ["#1B4332", "#2D6A4F", "#40916C", "#52B788", "#74C69D", "#95D5B2", "#B7E4C7", "#D8F3DC"] },
  lava: { id: "brush-lava", name: "Lava Lamp", category: "brush", kind: "brush", price: 450, source: "shop", colors: ["#FF2D00", "#FF6B00", "#FF9500", "#FFC300", "#B30000", "#6A040F", "#370617", "#F48C06"] },
  bubblegum: { id: "brush-bubblegum", name: "Bubblegum Pop", category: "brush", kind: "brush", price: 0, source: "level", level: 16, colors: ["#FF4FA3", "#FF7AB8", "#FFA6CE", "#FFD1E8", "#A78BFA", "#7DD3FC", "#FDE68A", "#FFF0F8"] },
  galaxy: { id: "brush-galaxy", name: "Galaxy Dust", category: "brush", kind: "brush", price: 0, source: "level", level: 32, colors: ["#0B1026", "#1B2A6B", "#3B3B98", "#6D5BD0", "#A66CFF", "#E0AAFF", "#FF6BD6", "#F8F0FF"] },
  sakura: { id: "brush-sakura", name: "Sakura Breeze", category: "brush", kind: "brush", price: 0, source: "level", level: 48, colors: ["#FFE4EF", "#FFC2D9", "#FFA6C9", "#FF8FB8", "#F472B6", "#B98BA8", "#8A6A7A", "#5A3D4A"] },
};

export const FRAMES = {
  none: { id: "frame-none", name: "No Frame", category: "frame", kind: "frame", price: 0, source: "default" },
  gold: { id: "frame-gold", name: "Gold Ring", category: "frame", kind: "frame", price: 400, source: "shop" },
  pulse: { id: "frame-pulse", name: "Pulse Frame", category: "frame", kind: "frame", price: 500, source: "shop" },
  silver: { id: "frame-silver", name: "Silver Ring", category: "frame", kind: "frame", price: 300, source: "shop", ring: "ring-2 ring-slate-400", preview: "border-slate-400" },
  emerald: { id: "frame-emerald", name: "Emerald Ring", category: "frame", kind: "frame", price: 450, source: "shop", ring: "ring-2 ring-emerald-400", preview: "border-emerald-400" },
  ruby: { id: "frame-ruby", name: "Ruby Ring", category: "frame", kind: "frame", price: 450, source: "shop", ring: "ring-2 ring-rose-500", preview: "border-rose-500" },
  sunny: { id: "frame-sunny", name: "Sunny Ring", category: "frame", kind: "frame", price: 500, source: "shop", ring: "ring-2 ring-amber-300", preview: "border-amber-300" },
  rainbow: { id: "frame-rainbow", name: "Rainbow Ring", category: "frame", kind: "frame", price: 600, source: "shop", ring: "ring-2 ring-fuchsia-400", preview: "border-fuchsia-400" },
  aurora: { id: "frame-aurora", name: "Aurora Frame", category: "frame", kind: "frame", price: 0, source: "level", level: 6 },
  bronze: { id: "frame-bronze", name: "Bronze Prestige", category: "frame", kind: "frame", price: 0, source: "level", level: 3 },
  legend: { id: "frame-legend", name: "Legend Halo", category: "frame", kind: "frame", price: 0, source: "level", level: 10 },
  circuit: { id: "frame-circuit", name: "Circuit Frame", category: "frame", kind: "frame", price: 0, source: "level", level: 12, ring: "ring-2 ring-cyan-400", preview: "border-cyan-400" },
  sunburst: { id: "frame-sunburst", name: "Sunburst Frame", category: "frame", kind: "frame", price: 0, source: "level", level: 18, ring: "ring-2 ring-orange-400", preview: "border-orange-400" },
  crystal: { id: "frame-crystal", name: "Crystal Frame", category: "frame", kind: "frame", price: 0, source: "level", level: 25, ring: "ring-2 ring-sky-300", preview: "border-sky-300" },
  nebula: { id: "frame-nebula", name: "Nebula Frame", category: "frame", kind: "frame", price: 0, source: "level", level: 34, ring: "ring-2 ring-indigo-400", preview: "border-indigo-400" },
  prism: { id: "frame-prism", name: "Prism Frame", category: "frame", kind: "frame", price: 0, source: "level", level: 42, ring: "ring-2 ring-violet-400 animate-pulse", preview: "border-violet-400" },
  mastery: { id: "frame-mastery", name: "Mastery Halo", category: "frame", kind: "frame", price: 0, source: "level", level: 50, ring: "ring-2 ring-yellow-300", preview: "border-yellow-300" },
};

export const TITLES = {
  title_doodle_chef: { id: "title_doodle_chef", name: "Doodle Chef", category: "title", kind: "title", price: 350, source: "shop" },
  title_chaos_artist: { id: "title_chaos_artist", name: "Chaos Artist", category: "title", kind: "title", price: 500, source: "shop" },
  title_prompt_wizard: { id: "title_prompt_wizard", name: "Prompt Wizard", category: "title", kind: "title", price: 450, source: "shop" },
  title_pixel_pirate: { id: "title_pixel_pirate", name: "Pixel Pirate", category: "title", kind: "title", price: 400, source: "shop" },
  title_snack_artist: { id: "title_snack_artist", name: "Snack Artist", category: "title", kind: "title", price: 350, source: "shop" },
  title_doodle_detective: { id: "title_doodle_detective", name: "Doodle Detective", category: "title", kind: "title", price: 500, source: "shop" },
  title_chaos_curator: { id: "title_chaos_curator", name: "Chaos Curator", category: "title", kind: "title", price: 550, source: "shop" },
  title_wave_rider: { id: "title_wave_rider", name: "Wave Rider", category: "title", kind: "title", price: 450, source: "shop" },
  title_star_collector: { id: "title_star_collector", name: "Star Collector", category: "title", kind: "title", price: 600, source: "shop" },
  title_rising_star: { id: "title_rising_star", name: "Rising Star", category: "title", kind: "title", price: 0, source: "level", level: 2 },
  title_relay_legend: { id: "title_relay_legend", name: "Relay Legend", category: "title", kind: "title", price: 0, source: "level", level: 5 },
  title_doodle_deity: { id: "title_doodle_deity", name: "Doodle Deity", category: "title", kind: "title", price: 0, source: "level", level: 10 },
  title_prompt_paladin: { id: "title_prompt_paladin", name: "Prompt Paladin", category: "title", kind: "title", price: 0, source: "level", level: 14 },
  title_sketch_sorcerer: { id: "title_sketch_sorcerer", name: "Sketch Sorcerer", category: "title", kind: "title", price: 0, source: "level", level: 20 },
  title_midnight_maestro: { id: "title_midnight_maestro", name: "Midnight Maestro", category: "title", kind: "title", price: 0, source: "level", level: 24 },
  title_color_commander: { id: "title_color_commander", name: "Color Commander", category: "title", kind: "title", price: 0, source: "level", level: 28 },
  title_line_legend: { id: "title_line_legend", name: "Line Legend", category: "title", kind: "title", price: 0, source: "level", level: 30 },
  title_galaxy_artist: { id: "title_galaxy_artist", name: "Galaxy Artist", category: "title", kind: "title", price: 0, source: "level", level: 38 },
  title_relay_grandmaster: { id: "title_relay_grandmaster", name: "Relay Grandmaster", category: "title", kind: "title", price: 0, source: "level", level: 40 },
  title_aurora_artist: { id: "title_aurora_artist", name: "Aurora Artist", category: "title", kind: "title", price: 0, source: "level", level: 45 },
  title_doodle_legend: { id: "title_doodle_legend", name: "Doodle Legend", category: "title", kind: "title", price: 0, source: "level", level: 50 },
};

export const EMOJI_PACKS = {
  default: { id: "emoji-default", name: "Starter Pack", category: "emoji", kind: "emoji", price: 0, source: "default", emojis: ["😂", "🔥", "👏", "🤔", "😮", "❤️"] },
  party: { id: "emoji-party", name: "Party Pack", category: "emoji", kind: "emoji", price: 250, source: "shop", emojis: ["🎉", "🥳", "🍕", "🎨", "✨", "🕺"] },
  animals: { id: "emoji-animals", name: "Animal Pack", category: "emoji", kind: "emoji", price: 300, source: "shop", emojis: ["🐱", "🐶", "🦆", "🐸", "🦄", "🐢"] },
  food: { id: "emoji-food", name: "Food Pack", category: "emoji", kind: "emoji", price: 300, source: "shop", emojis: ["🍕", "🍔", "🍟", "🌮", "🍩", "🍪"] },
  space: { id: "emoji-space", name: "Space Pack", category: "emoji", kind: "emoji", price: 350, source: "shop", emojis: ["🚀", "🛸", "🌕", "⭐", "👽", "🪐"] },
  spooky: { id: "emoji-spooky", name: "Spooky Pack", category: "emoji", kind: "emoji", price: 350, source: "shop", emojis: ["👻", "🎃", "🕷️", "🦇", "💀", "🧙"] },
  sports: { id: "emoji-sports", name: "Sports Pack", category: "emoji", kind: "emoji", price: 300, source: "shop", emojis: ["⚽", "🏀", "🎾", "🏆", "🥇", "🚴"] },
  music: { id: "emoji-music", name: "Music Pack", category: "emoji", kind: "emoji", price: 350, source: "shop", emojis: ["🎸", "🎤", "🥁", "🎧", "🎹", "🎵"] },
  weather: { id: "emoji-weather", name: "Weather Pack", category: "emoji", kind: "emoji", price: 300, source: "shop", emojis: ["☀️", "🌧️", "⚡", "❄️", "🌈", "🌙"] },
  fantasy: { id: "emoji-fantasy", name: "Fantasy Pack", category: "emoji", kind: "emoji", price: 0, source: "level", level: 15, emojis: ["🐉", "🧝", "⚔️", "🔮", "🦄", "🏰"] },
  neon: { id: "emoji-neon", name: "Neon Pack", category: "emoji", kind: "emoji", price: 0, source: "level", level: 22, emojis: ["💠", "⚡", "🌀", "✨", "💫", "🔷"] },
  oceanlife: { id: "emoji-ocean", name: "Ocean Pack", category: "emoji", kind: "emoji", price: 0, source: "level", level: 30, emojis: ["🐠", "🐙", "🦈", "🌊", "🐚", "🪸"] },
  festival: { id: "emoji-festival", name: "Festival Pack", category: "emoji", kind: "emoji", price: 0, source: "level", level: 40, emojis: ["🎆", "🎊", "🏮", "🎐", "🎏", "🎎"] },
};

export const PROMPT_PACKS = {
  default: { id: "promptpack-default", name: "Classic Mix", category: "promptPack", kind: "promptPack", price: 0, source: "default" },
  gaming: { id: "promptpack-gaming", name: "Gaming Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  unhinged: { id: "promptpack-unhinged", name: "Unhinged Pack", category: "promptPack", kind: "promptPack", price: 300, source: "shop" },
  movies: { id: "promptpack-movies", name: "Movies Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  animals: { id: "promptpack-animals", name: "Animals Pack", category: "promptPack", kind: "promptPack", price: 300, source: "shop" },
  food: { id: "promptpack-food", name: "Food Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  school: { id: "promptpack-school", name: "School Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  travel: { id: "promptpack-travel", name: "Travel Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  sports: { id: "promptpack-sports", name: "Sports Pack", category: "promptPack", kind: "promptPack", price: 350, source: "shop" },
  fantasy: { id: "promptpack-fantasy", name: "Fantasy Pack", category: "promptPack", kind: "promptPack", price: 400, source: "shop" },
  scifi: { id: "promptpack-scifi", name: "Sci-Fi Pack", category: "promptPack", kind: "promptPack", price: 0, source: "level", level: 20 },
  spooky: { id: "promptpack-spooky", name: "Spooky Pack", category: "promptPack", kind: "promptPack", price: 0, source: "level", level: 28 },
  myth: { id: "promptpack-myth", name: "Mythology Pack", category: "promptPack", kind: "promptPack", price: 0, source: "level", level: 35 },
  cosmic: { id: "promptpack-cosmic", name: "Cosmic Pack", category: "promptPack", kind: "promptPack", price: 0, source: "level", level: 44 },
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
  { level: 12, itemId: "theme-midnight", kind: "theme", name: "Midnight Indigo theme" },
  { level: 12, itemId: "frame-circuit", kind: "frame", name: "Circuit Frame" },
  { level: 14, itemId: "title_prompt_paladin", kind: "title", name: "Prompt Paladin title" },
  { level: 15, itemId: "emoji-fantasy", kind: "emoji", name: "Fantasy emoji pack" },
  { level: 16, itemId: "brush-bubblegum", kind: "brush", name: "Bubblegum Pop brush" },
  { level: 18, itemId: "frame-sunburst", kind: "frame", name: "Sunburst Frame" },
  { level: 20, itemId: "title_sketch_sorcerer", kind: "title", name: "Sketch Sorcerer title" },
  { level: 20, itemId: "promptpack-scifi", kind: "promptPack", name: "Sci-Fi prompt pack" },
  { level: 22, itemId: "emoji-neon", kind: "emoji", name: "Neon emoji pack" },
  { level: 24, itemId: "title_midnight_maestro", kind: "title", name: "Midnight Maestro title" },
  { level: 25, itemId: "theme-royal", kind: "theme", name: "Royal Velvet theme" },
  { level: 25, itemId: "frame-crystal", kind: "frame", name: "Crystal Frame" },
  { level: 28, itemId: "title_color_commander", kind: "title", name: "Color Commander title" },
  { level: 28, itemId: "promptpack-spooky", kind: "promptPack", name: "Spooky prompt pack" },
  { level: 30, itemId: "title_line_legend", kind: "title", name: "Line Legend title" },
  { level: 30, itemId: "emoji-ocean", kind: "emoji", name: "Ocean emoji pack" },
  { level: 32, itemId: "brush-galaxy", kind: "brush", name: "Galaxy Dust brush" },
  { level: 34, itemId: "frame-nebula", kind: "frame", name: "Nebula Frame" },
  { level: 35, itemId: "promptpack-myth", kind: "promptPack", name: "Mythology prompt pack" },
  { level: 36, itemId: "theme-cyber", kind: "theme", name: "Cyber Grid theme" },
  { level: 38, itemId: "title_galaxy_artist", kind: "title", name: "Galaxy Artist title" },
  { level: 40, itemId: "title_relay_grandmaster", kind: "title", name: "Relay Grandmaster title" },
  { level: 40, itemId: "emoji-festival", kind: "emoji", name: "Festival emoji pack" },
  { level: 42, itemId: "frame-prism", kind: "frame", name: "Prism Frame" },
  { level: 44, itemId: "promptpack-cosmic", kind: "promptPack", name: "Cosmic prompt pack" },
  { level: 45, itemId: "theme-aurora", kind: "theme", name: "Aurora Dream theme" },
  { level: 45, itemId: "title_aurora_artist", kind: "title", name: "Aurora Artist title" },
  { level: 48, itemId: "brush-sakura", kind: "brush", name: "Sakura Breeze brush" },
  { level: 50, itemId: "title_doodle_legend", kind: "title", name: "Doodle Legend title" },
  { level: 50, itemId: "frame-mastery", kind: "frame", name: "Mastery Halo frame" },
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
  const list = ownedIds instanceof Set ? ownedIds : new Set(ownedIds || []);
  // Admin debug can revoke a level reward temporarily with a marker in UserUnlock.
  if (item.source === "level" && list.has(`revoked:${item.id}`)) return false;
  if (isUnlockedByLevel(item, xp)) return true;
  return list.has(item.id);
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
    FRAMES[frameKey]?.ring ??
    {
      gold: "ring-2 ring-amber-400",
      pulse: "ring-2 ring-fuchsia-500 animate-pulse",
      bronze: "ring-2 ring-amber-700",
      aurora: "ring-2 ring-teal-400",
      legend: "ring-2 ring-berry",
    }[frameKey] ??
    ""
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

const DARK_THEME_KEYS = new Set(["dark", "oled", "midnight", "royal", "cyber", "aurora"]);

export function themeClass(themeKey) {
  return THEMES[themeKey] ? themeKey : "light";
}

/** Apply a theme to the document root and remember it for the next page load. */
export function applyTheme(themeKey) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const key = THEMES[themeKey] ? themeKey : "light";
  const themeClasses = Object.keys(THEMES)
    .filter((name) => name !== "light" && name !== "dark")
    .map((name) => `theme-${name}`);
  root.classList.remove("dark", ...themeClasses);
  // Dark surface themes need the dark utility overrides too.
  if (DARK_THEME_KEYS.has(key)) root.classList.add("dark");
  if (key !== "light" && key !== "dark") root.classList.add(`theme-${key}`);
  try {
    window.localStorage.setItem("doodlerelay_theme", key);
  } catch { /* ignore */ }
}
