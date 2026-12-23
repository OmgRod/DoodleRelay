import { Actor } from 'base44:runtime/actors';

const MAX_SEATS = 12;
const PROMPT_SECONDS = 75;
const NO_GUESS = '(no guess)';
const BOT_DRAW_PATIENCE = 9000;
const MODES = ['normal', 'score', 'animation'];

const BOT_NAMES = [
  'Inky', 'Blot', 'Ziggy', 'Pixel', 'Scribbles',
  'Wanda', 'Mochi', 'Pip', 'Noodle', 'Doodle Dan',
];

/* ------------------------------------------------------------------ *
 * Prompts. [text, recipe] - recipe is the bot doodle that goes with it.
 * ------------------------------------------------------------------ */
const PROMPTS = [
  ['A cat wearing a party hat', 'cat'],
  ['A very round dog', 'dog'],
  ['A tiny house on a hill', 'house'],
  ['A smiling sun', 'sun'],
  ['One lonely tree', 'tree'],
  ['A fish with legs', 'fish'],
  ['A very slow race car', 'car'],
  ['A boat full of penguins', 'boat'],
  ['A flower with too many petals', 'flower'],
  ['A robot learning to dance', 'robot'],
  ['A pizza with everything on it', 'pizza'],
  ['A birthday cake on fire', 'cake'],
  ['A friendly ghost', 'ghost'],
  ['A shooting star', 'star'],
  ['A heart made of balloons', 'heart'],
  ['Snowy mountains at sunrise', 'mountain'],
  ['A bird carrying a backpack', 'bird'],
  ['A balloon that is scared', 'balloon'],
  ['A giant mushroom', 'mushroom'],
  ['An umbrella in a storm', 'umbrella'],
  ['A snowman in summer', 'snowman'],
  ['A rocket with a flat tyre', 'rocket'],
  ['An ice cream that is melting', 'icecream'],
  ['A cup of coffee with a face', 'cup'],
  ['A dinosaur riding a bike'],
  ['A dragon who is late for work'],
  ['A shark in a bathtub'],
  ['A snail racing a turtle'],
  ['A superhero cat saving a sandwich'],
  ['A giraffe at a tea party'],
  ['A pizza delivery on the moon'],
  ['Two aliens sharing an umbrella'],
  ['A penguin on a skateboard'],
  ['A bear brushing its teeth'],
  ['A cow jumping on a trampoline'],
  ['A squirrel stealing a cookie'],
  ['A monkey in a spacesuit'],
  ['A witch with a broken broom'],
  ['A knight fighting a very small dragon'],
  ['A whale with a hat'],
  ['A hot air balloon over a city'],
  ['A castle made of cake'],
  ['A unicorn doing yoga'],
  ['A pirate with a rubber duck'],
  ['A snowman eating ice cream'],
  ['A dog walking a human'],
  ['A fish in a raincoat'],
  ['A very tall sandwich'],
  ['A jellyfish at a disco'],
  ['A fox in a sleeping bag'],
  ['A bee carrying a tiny bag'],
  ['A turtle with a jetpack'],
  ['A sloth doing maths'],
  ['A duck in a business suit'],
  ['A hamster on a treadmill'],
  ['A crab playing the drums'],
  ['A caterpillar on a rollercoaster'],
  ['A frog in a teacup'],
  ['An octopus doing five things'],
  ['A llama wearing sunglasses'],
  ['A shark eating spaghetti'],
  ['A ghost stuck in a jar'],
  ['A mouse lifting a dumbbell'],
  ['A pig flying a kite'],
  ['A dragon made of clouds'],
  ['A robot walking a dog'],
  ['A crocodile with a toothbrush'],
  ['A koala in a tree house'],
  ['A parrot telling a secret'],
  ['A rabbit pulling a carrot'],
  ['A seagull stealing chips'],
  ['A walrus on a bicycle'],
  ['A spider knitting a jumper'],
  ['A hedgehog holding a balloon'],
  ['A panda making pancakes'],
  ['A knight riding a unicorn'],
  ['A cat stuck in a tree'],
  ['A sheep in a raincoat'],
  ['A robot with a flower'],
  ['A hippo in a swimming pool'],
  ['A squirrel water skiing'],
  ['A dinosaur wearing socks'],
  ['A penguin in a tuxedo'],
  ['A cow on a bicycle'],
  ['An owl reading a book'],
  ['A crab at the beach'],
  ['A mermaid with a guitar'],
  ['A wizard with a tiny hat'],
  ['A train full of cats'],
  ['A spaceship shaped like a banana'],
  ['A bird sleeping in a shoe'],
  ['A giraffe wearing a scarf'],
  ['A bunny with a balloon'],
  ['A fish wearing glasses'],
  ['A cactus with a hat'],
  ['A snail with a suitcase'],
  ['A birthday party for a rock'],
  ['A robot eating ice cream'],
  ['A dragon sneezing fire'],
  ['A cat driving a bus'],
  ['A dog on a surfboard'],
  ['A ghost at a birthday party'],
  ['A bear eating honey'],
  ['A star with a face'],
  ['A cloud raining on a cat'],
  ['A moon with a nightcap'],
  ['A volcano with legs'],
  ['A sandwich with eyes'],
  ['A jellyfish in a jar'],
  ['A whale spouting a rainbow'],
  ['A penguin building a snowman'],
  ['A hot dog running away'],
  ['A taco wearing a hat'],
  ['A donut with sprinkles'],
  ['A cupcake with a candle'],
  ['A toaster that is scared'],
  ['A sleepy little monster'],
];

const RECIPE_BY_TEXT = new Map(PROMPTS.map(([text, recipe]) => [text, recipe || null]));

function randomPrompt(exclude) {
  for (let i = 0; i < 10; i++) {
    const p = PROMPTS[Math.floor(Math.random() * PROMPTS.length)][0];
    if (p !== exclude) return p;
  }
  return PROMPTS[0][0];
}

/* ------------------------------------------------------------------ *
 * Bot doodles - procedural strokes in normalised 0..1 space,
 * drawn on a 100 x 75 design grid (4:3, same shape as the board).
 * ------------------------------------------------------------------ */
const R = Math.PI;

function arcPts(cx, cy, rx, ry, a0, a1, steps) {
  const n = steps || 20;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return pts;
}

function circlePts(cx, cy, r, n) {
  return arcPts(cx, cy, r, r, 0, Math.PI * 2, n || 24);
}

function polyPts(arr, close) {
  return close ? arr.concat([arr[0]]) : arr.slice();
}

function flatten(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const x = Math.max(0, Math.min(1, pts[i][0] / 100));
    const y = Math.max(0, Math.min(1, pts[i][1] / 75));
    out.push(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
  }
  return out;
}

function pen() {
  const paths = [];
  let color = 0;
  let size = 1;
  const g = {
    paths,
    c(v) { color = v; return g; },
    s(v) { size = v; return g; },
    stroke(pts) {
      if (pts && pts.length > 1) paths.push({ c: color, s: size, p: flatten(pts) });
      return g;
    },
  };
  return g;
}

function dot(g, x, y) {
  g.s(2).stroke([[x, y], [x + 0.4, y + 0.4]]);
  g.s(1);
  return g;
}

// Ensure every prompt text has a recipe entry, even if null
// This map is built from PROMPTS below; keep in sync.
const RECIPE_BY_TEXT = new Map(PROMPTS.map(([text, recipe]) => [text.toLowerCase().trim(), recipe || null]));

const RECIPE_BY_TEXT_EXACT = new Map(PROMPTS.map(([text, recipe]) => [text, recipe || null]));

function findRecipeByText(promptText) {
  // 1. Exact match
  const exact = RECIPE_BY_TEXT_EXACT.get(promptText);
  if (exact) return exact;

  // 2. Lower-case trimmed exact match
  const lowered = RECIPE_BY_TEXT.get(promptText.toLowerCase().trim());
  if (lowered) return lowered;

  // 3. Substring match: prompt contains a recipe key
  const lower = promptText.toLowerCase();
  for (const [key, recipe] of RECIPE_BY_TEXT) {
    if (key && lower.includes(key)) return recipe;
  }

  // 4. Hash-based fallback
  if (promptText) {
    let h = 0;
    for (let i = 0; i < promptText.length; i++) h = (h * 31 + promptText.charCodeAt(i)) | 0;
    const keys = Array.from(RECIPE_BY_TEXT.keys());
    return RECIPE_BY_TEXT.get(keys[Math.abs(h) % keys.length]);
  }

  return null;
}

const RECIPES = {
  cat(g) {
    g.c(0).s(1);
    g.stroke(polyPts([[37, 30], [33, 13], [49, 24]], true));
    g.stroke(polyPts([[63, 30], [67, 13], [51, 24]], true));
    g.stroke(circlePts(50, 40, 15, 26));
    g.c(0).s(2);
    dot(g, 45, 38);
    dot(g, 55, 38);
    g.s(1).c(0);
    g.stroke([[48, 45], [52, 45]]);
    g.stroke([[50, 45], [50, 47]]);
    g.stroke(arcPts(46, 47, 4, 3, 0, R, 8));
    g.stroke(arcPts(54, 47, 4, 3, 0, R, 8));
    g.stroke([[35, 42], [26, 40]]);
    g.stroke([[35, 46], [26, 47]]);
    g.stroke([[65, 42], [74, 40]]);
    g.stroke([[65, 46], [74, 47]]);
    g.c(3).s(2).stroke([[44, 26], [56, 26]]);
    g.stroke(polyPts([[46, 25], [50, 11], [54, 25]], true));
    g.c(1);
    dot(g, 50, 10);
  },
  dog(g) {
    g.c(0).s(1);
    g.stroke(circlePts(50, 38, 14, 24));
    g.stroke(arcPts(36, 38, 6, 12, -0.7, 2.3, 12));
    g.stroke(arcPts(64, 38, 6, 12, 0.8, 3.8, 12));
    g.s(2);
    dot(g, 45, 35);
    dot(g, 55, 35);
    g.c(0).s(2);
    dot(g, 50, 43);
    g.s(1);
    g.stroke([[50, 43], [50, 47]]);
    g.stroke(arcPts(46, 47, 4, 3, 0, R, 8));
    g.stroke(arcPts(54, 47, 4, 3, 0, R, 8));
    g.c(1).s(2).stroke([[48, 50], [48, 56]]);
    g.c(0).s(1);
    g.stroke([[43, 25], [46, 19]]);
    g.stroke([[57, 25], [54, 19]]);
  },
  house(g) {
    g.c(0).s(1);
    g.stroke(polyPts([[30, 68], [30, 36], [70, 36], [70, 68]], true));
    g.stroke(polyPts([[26, 36], [50, 15], [74, 36]], true));
    g.stroke(polyPts([[44, 68], [44, 52], [56, 52], [56, 68]]));
    g.stroke(polyPts([[34, 44], [42, 44], [42, 50], [34, 50]], true));
    g.stroke(polyPts([[61, 22], [61, 11], [68, 11], [68, 17]]));
    g.c(4).s(1);
    g.stroke(arcPts(30, 70, 8, 3, Math.PI, Math.PI * 2, 8));
    g.stroke(arcPts(66, 71, 9, 3, Math.PI, Math.PI * 2, 8));
  },
  sun(g) {
    g.c(3).s(1).stroke(circlePts(50, 38, 13));
    g.c(2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.stroke([
        [50 + Math.cos(a) * 17, 38 + Math.sin(a) * 17],
        [50 + Math.cos(a) * 24, 38 + Math.sin(a) * 24],
      ]);
    }
    g.c(0).s(2);
    dot(g, 46, 36);
    dot(g, 54, 36);
    g.c(0).s(1);
    g.stroke(arcPts(50, 39, 6, 5, 0.25, Math.PI - 0.25, 10));
  },
  tree(g) {
    g.c(0).s(1);
    g.stroke([[48, 68], [48, 40]]);
    g.stroke([[52, 68], [52, 40]]);
    g.c(4).s(1);
    g.stroke(circlePts(50, 30, 14, 22));
    g.stroke(circlePts(37, 36, 10, 20));
    g.stroke(circlePts(63, 36, 10, 20));
    g.c(0).s(1);
    g.stroke(arcPts(50, 70, 14, 3, Math.PI, Math.PI * 2, 8));
  },
  fish(g) {
    g.c(5).s(1);
    g.stroke(arcPts(48, 40, 18, 12, 0, Math.PI * 2, 26));
    g.stroke(polyPts([[66, 40], [78, 29], [78, 51]], true));
    g.stroke(arcPts(48, 28, 8, 5, Math.PI * 1.1, Math.PI * 1.9, 8));
    g.c(0).s(2);
    dot(g, 39, 37);
    g.c(3).s(2);
    dot(g, 30, 22);
    dot(g, 24, 15);
  },
  car(g) {
    g.c(1).s(1);
    g.stroke(polyPts([[18, 52], [22, 38], [40, 33], [58, 33], [70, 43], [82, 46], [82, 52], [18, 52]], true));
    g.c(0).s(1);
    g.stroke(circlePts(30, 55, 7, 16));
    g.stroke(circlePts(68, 55, 7, 16));
    g.stroke(polyPts([[37, 37], [52, 37], [58, 43], [33, 43]], true));
    g.c(3).s(2);
    dot(g, 78, 48);
    g.c(5).s(1);
    g.stroke([[14, 40], [8, 40]]);
  },
  boat(g) {
    g.c(0).s(1);
    g.stroke(polyPts([[20, 50], [80, 50], [70, 62], [30, 62]], true));
    g.stroke([[50, 50], [50, 18]]);
    g.c(3).s(1);
    g.stroke(polyPts([[52, 22], [74, 46], [52, 46]], true));
    g.c(5).s(1);
    g.stroke(arcPts(30, 65, 8, 4, 0, Math.PI, 8));
    g.stroke(arcPts(52, 67, 8, 4, 0, Math.PI, 8));
    g.stroke(arcPts(72, 65, 8, 4, 0, Math.PI, 8));
  },
  flower(g) {
    g.c(4).s(1);
    g.stroke([[50, 70], [50, 40]]);
    g.stroke(polyPts([[50, 58], [39, 50], [48, 50]], true));
    g.stroke(polyPts([[50, 63], [61, 55], [52, 55]], true));
    g.c(1).s(1);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.stroke(circlePts(50 + Math.cos(a) * 8, 31 + Math.sin(a) * 8, 6, 14));
    }
    g.c(3).s(2);
    dot(g, 50, 31);
  },
  robot(g) {
    g.c(5).s(1);
    g.stroke(polyPts([[36, 24], [64, 24], [64, 44], [36, 44]], true));
    g.stroke([[50, 24], [50, 16]]);
    g.c(1).s(2);
    dot(g, 50, 14);
    g.c(0).s(2);
    dot(g, 44, 33);
    dot(g, 56, 33);
    g.c(0).s(1);
    g.stroke([[46, 39], [54, 39]]);
    g.c(5).s(1);
    g.stroke(polyPts([[40, 44], [40, 62], [60, 62], [60, 44]]));
    g.stroke([[40, 50], [30, 56]]);
    g.stroke([[60, 50], [70, 56]]);
    g.stroke([[44, 62], [44, 70]]);
    g.stroke([[56, 62], [56, 70]]);
    g.c(3).s(2);
    dot(g, 50, 53);
  },
  pizza(g) {
    g.c(3).s(1);
    g.stroke(polyPts([[50, 70], [24, 22], [76, 22]], true));
    g.c(0).s(1);
    g.stroke(arcPts(50, 22, 26, 8, Math.PI, Math.PI * 2, 16));
    g.c(1).s(2);
    dot(g, 44, 40);
    dot(g, 56, 48);
    dot(g, 50, 30);
  },
  cake(g) {
    g.c(1).s(1);
    g.stroke(polyPts([[26, 64], [26, 46], [74, 46], [74, 64]], true));
    g.c(3).s(1);
    g.stroke([[26, 54], [74, 54]]);
    g.c(0).s(1);
    g.stroke(arcPts(50, 46, 24, 8, Math.PI, Math.PI * 2, 16));
    g.stroke([[50, 36], [50, 26]]);
    g.c(2).s(2);
    dot(g, 50, 22);
  },
  ghost(g) {
    g.c(6).s(1);
    g.stroke(arcPts(50, 38, 16, 16, Math.PI, Math.PI * 2, 16));
    g.stroke([[34, 38], [34, 60]]);
    g.stroke([[66, 38], [66, 60]]);
    g.stroke(polyPts([[34, 60], [40, 54], [46, 60], [52, 54], [58, 60], [66, 60]]));
    g.c(0).s(2);
    dot(g, 44, 36);
    dot(g, 56, 36);
    g.c(0).s(1);
    g.stroke(arcPts(50, 44, 4, 4, 0.2, Math.PI - 0.2, 8));
  },
  star(g) {
    g.c(3).s(1);
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 24 : 10;
      pts.push([50 + Math.cos(a) * r, 40 + Math.sin(a) * r]);
    }
    g.stroke(polyPts(pts, true));
    g.c(2).s(2);
    dot(g, 50, 40);
  },
  heart(g) {
    g.c(1).s(1);
    g.stroke([[50, 66], [28, 44]]);
    g.stroke(arcPts(39, 33, 11, 11, Math.PI * 0.95, Math.PI * 2.05, 14));
    g.stroke(arcPts(61, 33, 11, 11, Math.PI * 0.95, Math.PI * 2.05, 14));
    g.stroke([[72, 44], [50, 66]]);
  },
  mountain(g) {
    g.c(5).s(1);
    g.stroke(polyPts([[12, 66], [38, 24], [58, 66]], true));
    g.stroke(polyPts([[44, 66], [64, 34], [88, 66]], true));
    g.c(3).s(1);
    g.stroke(polyPts([[32, 35], [38, 24], [44, 35]], true));
    g.stroke(polyPts([[58, 45], [64, 34], [70, 45]], true));
    g.c(2).s(2);
    dot(g, 80, 18);
  },
  bird(g) {
    g.c(5).s(1);
    g.stroke(arcPts(48, 40, 16, 12, 0, Math.PI * 2, 24));
    g.stroke(arcPts(45, 38, 8, 6, 0.4, 2.4, 10));
    g.c(2).s(1);
    g.stroke(polyPts([[64, 38], [75, 41], [64, 44]], true));
    g.c(0).s(2);
    dot(g, 56, 35);
    g.c(2).s(1);
    g.stroke([[46, 52], [46, 61]]);
    g.stroke([[52, 52], [52, 61]]);
  },
  balloon(g) {
    g.c(1).s(1);
    g.stroke(arcPts(50, 32, 14, 17, 0, Math.PI * 2, 26));
    g.stroke(polyPts([[47, 50], [53, 50], [50, 55]], true));
    g.c(0).s(1);
    g.stroke([[50, 55], [53, 62], [48, 69]]);
    g.c(3).s(2);
    dot(g, 44, 24);
  },
  mushroom(g) {
    g.c(1).s(1);
    g.stroke(arcPts(50, 40, 26, 20, Math.PI, Math.PI * 2, 20));
    g.stroke([[24, 40], [76, 40]]);
    g.c(0).s(1);
    g.stroke(polyPts([[42, 40], [42, 64], [58, 64], [58, 40]]));
    g.c(0).s(2);
    dot(g, 40, 32);
    dot(g, 58, 29);
    dot(g, 50, 36);
  },
  umbrella(g) {
    g.c(5).s(1);
    g.stroke(arcPts(50, 42, 26, 20, Math.PI, Math.PI * 2, 20));
    g.stroke([[24, 42], [76, 42]]);
    g.c(0).s(1);
    g.stroke([[37, 42], [33, 22]]);
    g.stroke([[50, 42], [50, 20]]);
    g.stroke([[63, 42], [67, 22]]);
    g.stroke([[50, 42], [50, 60]]);
    g.stroke(arcPts(44, 60, 6, 5, 0, Math.PI, 8));
    g.c(5).s(1);
    g.stroke([[24, 54], [22, 62]]);
    g.stroke([[70, 57], [68, 65]]);
    g.stroke([[40, 66], [38, 72]]);
  },
  snowman(g) {
    g.c(0).s(1);
    g.stroke(circlePts(50, 56, 14, 22));
    g.stroke(circlePts(50, 34, 10, 20));
    g.c(0).s(2);
    dot(g, 46, 32);
    dot(g, 54, 32);
    g.c(2).s(2);
    g.stroke([[50, 35], [59, 37]]);
    g.c(0).s(1);
    g.stroke([[36, 52], [25, 44]]);
    g.stroke([[64, 52], [75, 44]]);
    g.c(1).s(1);
    g.stroke([[41, 25], [59, 25]]);
    g.c(6).s(1);
    g.stroke(polyPts([[42, 20], [42, 12], [58, 12], [58, 20]], true));
    g.stroke([[44, 12], [56, 12]]);
  },
  rocket(g) {
    g.c(0).s(1);
    g.stroke(polyPts([[50, 10], [62, 34], [62, 56], [38, 56], [38, 34]], true));
    g.stroke(polyPts([[38, 44], [28, 58], [38, 56]], true));
    g.stroke(polyPts([[62, 44], [72, 58], [62, 56]], true));
    g.stroke(circlePts(50, 34, 6, 14));
    g.c(2).s(1);
    g.stroke(polyPts([[44, 57], [50, 70], [56, 57]]));
    g.c(1).s(1);
    g.stroke([[46, 60], [50, 73], [54, 60]]);
  },
  icecream(g) {
    g.c(2).s(1);
    g.stroke(polyPts([[40, 40], [60, 40], [50, 70]], true));
    g.stroke([[43, 48], [53, 45]]);
    g.stroke([[46, 56], [56, 52]]);
    g.c(1).s(1);
    g.stroke(circlePts(50, 30, 12, 22));
    g.c(3).s(1);
    g.stroke(circlePts(41, 22, 7, 14));
    g.c(1).s(2);
    dot(g, 50, 11);
  },
  cup(g) {
    g.c(0).s(1);
    g.stroke(polyPts([[32, 34], [68, 34], [64, 64], [36, 64]], true));
    g.stroke(arcPts(68, 44, 8, 9, -1.4, 1.4, 12));
    g.stroke([[32, 41], [68, 41]]);
    g.c(2).s(1);
    g.stroke([[44, 27], [42, 19], [46, 12]]);
    g.stroke([[55, 27], [57, 19], [53, 12]]);
  },
};

const FALLBACKS = [
  function landscape(g) {
    g.c(3).s(1).stroke(circlePts(76, 17, 8, 16));
    g.c(5).s(1).stroke(arcPts(30, 68, 28, 13, Math.PI, Math.PI * 2, 14));
    g.c(4).s(1).stroke(arcPts(64, 70, 32, 15, Math.PI, Math.PI * 2, 14));
    g.c(0).s(1);
    g.stroke(circlePts(48, 38, 6, 14));
    g.stroke([[48, 44], [48, 57]]);
    g.stroke([[48, 48], [40, 53]]);
    g.stroke([[48, 48], [56, 53]]);
    g.stroke([[48, 57], [42, 66]]);
    g.stroke([[48, 57], [54, 66]]);
  },
  function thing(g) {
    g.c(1).s(1).stroke(circlePts(50, 38, 17, 24));
    g.c(6).s(1).stroke(arcPts(50, 38, 24, 20, 0.2, 2.2, 12));
    g.c(2).s(1).stroke(polyPts([[50, 55], [44, 66], [56, 66]], true));
    g.c(0).s(2);
    dot(g, 44, 34);
    dot(g, 56, 34);
    g.c(0).s(1);
    g.stroke(arcPts(50, 42, 5, 4, 0.2, Math.PI - 0.2, 8));
    g.c(5).s(1);
    g.stroke([[28, 20], [22, 14]]);
    g.stroke([[72, 20], [78, 14]]);
  },
  function boxes(g) {
    g.c(5).s(1).stroke(polyPts([[26, 50], [46, 50], [46, 68], [26, 68]], true));
    g.c(1).s(1).stroke(polyPts([[52, 36], [76, 36], [76, 68], [52, 68]], true));
    g.c(3).s(1).stroke(polyPts([[34, 14], [58, 14], [58, 32], [34, 32]], true));
    g.c(0).s(1);
    g.stroke([[52, 52], [76, 52]]);
    g.stroke([[64, 36], [64, 52]]);
    g.stroke([[34, 60], [46, 60]]);
  },
];

function botDrawing(promptText) {
  const g = pen();
  const recipeFn = findRecipeByText(promptText);
  if (recipeFn) {
    recipeFn(g);
  } else {
    // Last resort: draw a cat (most common fallback)
    RECIPES.cat(g);
  }
  return g.paths.slice(0, 80);
}

/* ------------------------------------------------------------------ */

function blankState() {
  return {
    phase: 'lobby',
    mode: 'normal',
    botAi: true,
    hostSeat: null,
    settings: { drawSeconds: 90, guessSeconds: 45, closingStep: false },
    seats: [],
    books: [],
    turn: -1,
    deadline: 0,
    prompts: {},
    seedDrawings: {},
    revealIndex: 0,
    scores: {},
    lastScores: null,
  };
}

/** Canonical text for adjacency scoring: case, punctuation and leading articles ignored. */
function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(a|an|the)\s+/, '');
}

/** Copies a frame with a small offset - a bot's incremental motion change. */
function nudgeStrokes(strokes, dx, dy) {
  return (Array.isArray(strokes) ? strokes : []).map((stroke) => ({
    c: stroke.c,
    s: stroke.s,
    p: stroke.p.map((value, i) =>
      Math.round(Math.max(0, Math.min(1, value + (i % 2 === 0 ? dx : dy))) * 1000) / 1000
    ),
  }));
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampAr(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 4 / 3;
  return Math.max(0.4, Math.min(2.5, Math.round(n * 100) / 100));
}

function cleanStrokes(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  let points = 0;
  for (const stroke of raw.slice(0, 300)) {
    if (!stroke || typeof stroke !== 'object' || !Array.isArray(stroke.p)) continue;
    const p = [];
    for (let i = 0; i + 1 < stroke.p.length && points < 4000; i += 2) {
      const x = Number(stroke.p[i]);
      const y = Number(stroke.p[i + 1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      p.push(Math.round(Math.max(0, Math.min(1, x)) * 1000) / 1000);
      p.push(Math.round(Math.max(0, Math.min(1, y)) * 1000) / 1000);
      points += 1;
    }
    if (p.length < 2) continue;
    out.push({
      c: clampInt(stroke.c, 0, 7, 0),
      s: clampInt(stroke.s, 0, 2, 1),
      p,
    });
  }
  return out;
}

export default class RelayRoom extends Actor {
  state = null;
  connSeat = new Map();
  seatConn = new Map();
  drafts = {};
  lastError = '';

  async ensure() {
    if (this.state) return;
    const saved = await this.storage.get('state');
    this.state = saved && typeof saved === 'object' ? saved : blankState();
    this.sanitize();
    const conns = await this.storage.get('conns');
    const live = new Set(this.getConnections().map((c) => c.id));
    if (Array.isArray(conns)) {
      for (const entry of conns) {
        if (!Array.isArray(entry)) continue;
        const [connId, seat] = entry;
        if (live.has(connId) && !this.connSeat.has(connId)) {
          this.connSeat.set(connId, seat);
          this.seatConn.set(seat, connId);
        }
      }
    }
    for (const seat of this.state.seats) {
      if (!seat.isBot) seat.connected = this.seatConn.has(seat.seat);
    }
  }

  /* ---------------- rules ---------------- */

  /** Relay steps: each album visits every other player once (N-1), plus an optional closing step. */
  relaySteps() {
    const st = this.state;
    const base = Math.max(0, st.seats.length - 1);
    return base + (base > 0 && st.settings.closingStep ? 1 : 0);
  }

  /** At relay step `turn` (0-based) player i carries album (i - turn - 1) mod N - never their own. */
  albumIndexFor(playerIndex, turn) {
    const count = this.state.seats.length;
    if (count < 1) return 0;
    return (((playerIndex - (turn + 1)) % count) + count) % count;
  }

  /** Animation redraws on every step; otherwise drawing and captioning strictly alternate. */
  entryKindFor(turn) {
    if (this.state.mode === 'animation') return 'draw';
    return turn % 2 === 0 ? 'draw' : 'guess';
  }

  /**
   * Rejects or deterministically normalizes any state that breaks the invariants:
   * one album per player, a seed in every album, type alternation per entry, and a
   * reveal index that stays inside the album list.
   */
  sanitize() {
    const st = this.state;
    if (!st || typeof st !== 'object') {
      this.state = blankState();
      return;
    }
    const base = blankState();
    for (const key of Object.keys(base)) {
      if (st[key] === undefined) st[key] = base[key];
    }
    if (!MODES.includes(st.mode)) st.mode = 'normal';
    if (typeof st.botAi !== 'boolean') st.botAi = true;
    if (!st.scores || typeof st.scores !== 'object') st.scores = {};
    if (!st.seedDrawings || typeof st.seedDrawings !== 'object') st.seedDrawings = {};
    if (!st.prompts || typeof st.prompts !== 'object') st.prompts = {};
    if (!Array.isArray(st.seats)) st.seats = [];
    if (!Array.isArray(st.books)) st.books = [];
    st.settings = { ...base.settings, ...(st.settings && typeof st.settings === 'object' ? st.settings : {}) };

    if (st.phase !== 'lobby' && st.books.length !== st.seats.length) {
      this.state = { ...blankState(), scores: st.scores };
      return;
    }

    if (st.phase === 'turn' && (st.turn < 0 || st.turn >= this.relaySteps())) {
      st.phase = 'reveal';
      st.revealIndex = 0;
      st.deadline = 0;
    }
    if (st.phase === 'reveal') {
      const last = Math.max(0, st.books.length - 1);
      st.revealIndex = Math.min(Math.max(0, Math.round(Number(st.revealIndex)) || 0), last);
      st.deadline = 0;
    }
    if (st.phase === 'lobby') {
      st.turn = -1;
      st.deadline = 0;
    }

    for (const book of st.books) {
      if (!book || !Array.isArray(book.pages)) continue;
      book.pages.forEach((page, j) => {
        if (!page) return;
        const drawingStep = st.mode === 'animation' ? true : j % 2 === 1;
        const want = j === 0
          ? st.mode === 'animation' ? 'draw' : 'prompt'
          : drawingStep ? 'draw' : 'guess';
        if (page.kind !== want) {
          page.kind = want;
          if (want === 'draw') {
            if (!Array.isArray(page.drawing)) page.drawing = [];
            page.text = '';
          } else {
            if (typeof page.text !== 'string') page.text = '';
            page.drawing = null;
          }
        }
        page.type = want === 'draw' ? 'drawing' : 'text';
      });
    }
  }

  async handleStart() {
    await this.ensure();
    await this.tick();
    this.pushAll();
  }

  async handleConnect(conn) {
    await this.ensure();
    const st = this.state;
    const known = this.connSeat.get(conn.id);

    if (known != null && st.seats.some((s) => s.seat === known)) {
      this.seatConn.set(known, conn.id);
      const seat = st.seats.find((s) => s.seat === known);
      seat.connected = true;
    } else if (st.phase === 'lobby') {
      if (st.seats.length >= MAX_SEATS) {
        conn.reject(4001, 'This room is full.');
        return;
      }
      const seatNo = st.seats.reduce((max, s) => Math.max(max, s.seat), 0) + 1;
      st.seats.push({ seat: seatNo, name: '', isBot: false, connected: true, joinedAt: Date.now() });
      this.connSeat.set(conn.id, seatNo);
      this.seatConn.set(seatNo, conn.id);
    } else {
      const free = st.seats.find((s) => !s.isBot && !s.connected && !this.seatConn.has(s.seat));
      if (!free) {
        conn.reject(4003, 'That game has already started.');
        return;
      }
      free.connected = true;
      this.connSeat.set(conn.id, free.seat);
      this.seatConn.set(free.seat, conn.id);
    }

    this.ensureHost();
    await this.persistConns();
    await this.persist();
    this.pushAll();
  }

  async handleClose(conn) {
    await this.ensure();
    const seatNo = this.connSeat.get(conn.id);
    if (seatNo == null) return;
    this.connSeat.delete(conn.id);
    if (this.seatConn.get(seatNo) === conn.id) this.seatConn.delete(seatNo);
    const seat = this.state.seats.find((s) => s.seat === seatNo);
    if (seat && !seat.isBot) seat.connected = false;
    this.ensureHost();
    await this.persistConns();
    await this.persist();
    this.pushAll();
  }

  async handleMessage(conn, msg) {
    try {
      await this.processMessage(conn, msg);
    } catch (err) {
      this.report(err, conn);
    }
  }

  report(err, conn) {
    const detail = err && err.message ? err.message : String(err);
    this.lastError = detail;
    const payload = { type: 'error', message: `Room hiccup: ${detail}` };
    if (conn) conn.send(payload);
    else for (const c of this.getConnections()) c.send(payload);
  }

  async processMessage(conn, msg) {
    await this.ensure();
    await this.tick();
    if (!msg || typeof msg !== 'object') return;
    const st = this.state;
    const seatNo = this.connSeat.get(conn.id);
    if (seatNo == null) return;
    const seat = st.seats.find((s) => s.seat === seatNo);
    if (!seat) return;
    const isHost = st.hostSeat === seatNo;

    switch (msg.type) {
      case 'sync': {
        this.pushAll();
        return;
      }
      case 'join': {
        const name = String(msg.name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
        if (!name) return;
        seat.name = name;
        if (msg.userId) seat.userId = String(msg.userId);
        if (typeof msg.profileImage === 'string' || msg.profileImage === null) seat.profileImage = msg.profileImage;
        await this.persist();
        this.pushAll();
        return;
      }
      case 'settings': {
        if (!isHost || st.phase !== 'lobby') return;
        st.settings.drawSeconds = clampInt(msg.drawSeconds, 30, 180, st.settings.drawSeconds);
        st.settings.guessSeconds = clampInt(msg.guessSeconds, 20, 120, st.settings.guessSeconds);
        if (typeof msg.closingStep === 'boolean') st.settings.closingStep = msg.closingStep;
        await this.persist();
        this.pushAll();
        return;
      }
      case 'mode': {
        if (!isHost || st.phase !== 'lobby') return;
        const mode = String(msg.mode || '');
        if (!MODES.includes(mode)) return;
        st.mode = mode;
        st.scores = {};
        st.lastScores = null;
        await this.persist();
        this.pushAll();
        return;
      }
      case 'bot_ai': {
        if (!isHost) return;
        const enabled = msg.enabled !== false;
        if (st.botAi === enabled) return;
        st.botAi = enabled;
        await this.persist();
        this.pushAll();
        return;
      }
      case 'add_bot': {
        if (!isHost || st.phase !== 'lobby' || st.seats.length >= MAX_SEATS) return;
        const used = new Set(st.seats.map((s) => s.name));
        const name = BOT_NAMES.find((n) => !used.has(n)) || `Bot ${st.seats.length + 1}`;
        const next = st.seats.reduce((max, s) => Math.max(max, s.seat), 0) + 1;
        st.seats.push({ seat: next, name, isBot: true, connected: true, joinedAt: Date.now() });
        await this.persist();
        this.pushAll();
        return;
      }
      case 'remove_bot': {
        if (!isHost || st.phase !== 'lobby') return;
        const target = st.seats.find((s) => s.isBot && s.seat === Number(msg.seat));
        if (!target) return;
        st.seats = st.seats.filter((s) => s !== target);
        await this.persist();
        this.pushAll();
        return;
      }
      case 'start': {
        if (!isHost || st.phase !== 'lobby') return;
        if (st.seats.length < 2) {
          conn.send({ type: 'error', message: 'You need at least two players - add a bot to fill a seat.' });
          return;
        }
        if (st.seats.some((s) => !s.isBot && !s.name)) {
          conn.send({ type: 'error', message: 'Everyone needs a name before the game can start.' });
          return;
        }
        await this.startGame();
        return;
      }
      case 'prompt': {
        if (st.phase !== 'prompts' || st.mode === 'animation') return;
        const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!text) return;
        st.prompts[seatNo] = text;
        await this.afterSubmit();
        return;
      }
      case 'draft': {
        if (st.phase === 'prompts' && st.mode === 'animation') {
          if (st.seedDrawings[seatNo]) return;
          this.drafts[seatNo] = cleanStrokes(msg.strokes);
          await this.persist();
          return;
        }
        if (st.phase !== 'turn') return;
        const loc = this.pageForSeat(seatNo);
        if (!loc || loc.page.kind !== 'draw' || loc.page.filled) return;
        this.drafts[seatNo] = cleanStrokes(msg.strokes);
        await this.persist();
        return;
      }
      case 'submit_drawing': {
        if (msg.turn !== undefined && Number(msg.turn) !== st.turn) return;
        if (st.phase === 'prompts' && st.mode === 'animation') {
          if (st.seedDrawings[seatNo]) return;
          st.seedDrawings[seatNo] = { strokes: cleanStrokes(msg.strokes), ar: clampAr(msg.ar) };
          delete this.drafts[seatNo];
          await this.afterSubmit();
          return;
        }
        if (st.phase !== 'turn') return;
        const loc = this.pageForSeat(seatNo);
        if (!loc || loc.page.kind !== 'draw' || loc.page.filled) return;
        loc.page.drawing = cleanStrokes(msg.strokes);
        loc.page.ar = clampAr(msg.ar);
        loc.page.filled = true;
        delete this.drafts[seatNo];
        await this.afterSubmit();
        return;
      }
      case 'submit_guess': {
        if (st.phase !== 'turn') return;
        if (msg.turn !== undefined && Number(msg.turn) !== st.turn) return;
        const loc = this.pageForSeat(seatNo);
        if (!loc || loc.page.kind !== 'guess' || loc.page.filled) return;
        // Prevent self-guessing: you cannot guess your own drawing
        i        const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);

        loc.page.filled = true;
        await this.afterSubmit();
        return;
      }
      case 'bot_draw': {
        loc.page.text = text || NO_GUESS;
        if (!isHost || st.phase !== 'turn') return;
        if (Number(msg.turn) !== st.turn) return;
        const botSeat = Number(msg.seat);
        const bot = st.seats.find((s) => s.seat === botSeat);
        if (!bot || !bot.isBot) return;
        const loc = this.pageForSeat(botSeat);
        if (!loc || loc.page.kind !== 'draw' || loc.page.filled) return;
        const strokes = cleanStrokes(msg.strokes);
        if (strokes.length === 0) return;
        loc.page.drawing = strokes;
        loc.page.ar = clampAr(msg.ar);
        loc.page.filled = true;
        delete loc.page.askedAt;
        await this.afterSubmit();
        return;
      }
      case 'reveal': {
        if (!isHost || st.phase !== 'reveal' || st.books.length === 0) return;
        st.revealIndex = clampInt(msg.index, 0, st.books.length - 1, st.revealIndex);
        await this.persist();
        this.pushAll();
        return;
      }
      case 'next_reveal': {
        if (!isHost || st.phase !== 'reveal') return;
        st.revealIndex += 1;
        if (st.revealIndex >= st.books.length) {
          st.phase = 'lobby';
          st.books = [];
          st.prompts = {};
          st.seedDrawings = {};
          st.turn = -1;
          st.deadline = 0;
          st.revealIndex = 0;
        }
        await this.persist();
        this.pushAll();
        return;
      }
      default:
        return;
    }
  }

  async handleWake(key) {
    try {
      await this.processWake(key);
    } catch (err) {
      this.report(err, null);
    }
  }

  async processWake() {
    await this.ensure();
    await this.tick();
    this.pushAll();
  }

  /**
   * Room heartbeat. Every client message (including the periodic sync) drives
   * this, so bots and the turn clock never depend on a scheduled wake landing.
   */
  async tick() {
    const st = this.state;
    if (!st) return;
    if (st.phase !== 'prompts' && st.phase !== 'turn') return;
    const now = Date.now();
    let acted = false;
    for (const seat of st.seats) {
      if (!seat.isBot || !seat.botDue) continue;
      if (now < seat.botDue) continue;
      seat.botDue = 0;
      if (this.botAct(seat.seat)) acted = true;
    }
    if (st.deadline > 0 && now >= st.deadline) {
      await this.expire();
      return;
    }
    if (acted) await this.afterSubmit();
  }

  /**
   * The host is the longest-standing connected player. When the host leaves,
   * the next person who has been in the room the longest takes over.
   */
  ensureHost() {
    const st = this.state;
    const host = st.seats.find((s) => s.seat === st.hostSeat);
    if (host && (host.isBot || host.connected)) return;
    let next = null;
    for (const seat of st.seats) {
      if (seat.isBot || !seat.connected) continue;
      if (!next || (seat.joinedAt || 0) < (next.joinedAt || 0)) next = seat;
    }
    st.hostSeat = next ? next.seat : null;
  }

  /* ---------------- game flow ---------------- */

  async startGame() {
    const st = this.state;
    st.books = st.seats.map((s) => ({ ownerSeat: s.seat, pages: [] }));
    st.prompts = {};
    st.seedDrawings = {};
    st.turn = -1;
    st.revealIndex = 0;
    st.lastScores = null;
    st.phase = 'prompts';
    st.deadline = Date.now() + PROMPT_SECONDS * 1000;
    this.drafts = {};
    this.dueBots();
    await this.persist();
    this.pushAll();
  }

  async beginTurns() {
    const st = this.state;
    st.books.forEach((book, i) => {
      const seat = st.seats[i];
      if (st.mode === 'animation') {
        const seed = st.seedDrawings[seat.seat];
        book.pages.push({
          kind: 'draw',
          type: 'drawing',
          seat: seat.seat,
          text: '',
          drawing: (seed && seed.strokes) || [],
          ar: (seed && seed.ar) || 4 / 3,
          filled: true,
        });
        return;
      }
      book.pages.push({
        kind: 'prompt',
        type: 'text',
        seat: seat.seat,
        text: st.prompts[seat.seat] || randomPrompt(),
        drawing: null,
        ar: 4 / 3,
        filled: true,
      });
    });
    await this.startTurn(0);
  }

  async startTurn(turn) {
    const st = this.state;
    const count = st.seats.length;
    if (count < 2 || turn >= this.relaySteps()) {
      await this.enterReveal();
      return;
    }
    st.phase = 'turn';
    st.turn = turn;
    const kind = this.entryKindFor(turn);
    const isDraw = kind === 'draw';
    for (let i = 0; i < count; i++) {
      const book = st.books[this.albumIndexFor(i, turn)];
      book.pages.push({
        kind,
        type: isDraw ? 'drawing' : 'text',
        seat: st.seats[i].seat,
        text: '',
        drawing: null,
        ar: 4 / 3,
        filled: false,
      });
    }
    if (isDraw && st.botAi) {
      const asked = Date.now();
      for (const book of st.books) {
        const page = book.pages[book.pages.length - 1];
        if (page && page.kind === 'draw' && st.seats.some((s) => s.isBot && s.seat === page.seat)) {
          page.askedAt = asked;
          // Set the prompt text on the draw page so the bot knows what to draw
          // but only the prompt, not any previous drawing context
          const currentPrompt = st.prompts[page.seat];
          if (currentPrompt) {
            page.text = currentPrompt;
          }
        }
      }
    }
    st.deadline = Date.now() + (isDraw ? st.settings.drawSeconds : st.settings.guessSeconds) * 1000;
    this.drafts = {};
    this.dueBots();
    await this.persist();
    this.pushAll();
  }

  async enterReveal() {
    const st = this.state;
    const scored = st.phase === 'reveal';
    st.phase = 'reveal';
    st.revealIndex = 0;
    st.deadline = 0;
    if (st.mode === 'score' && !scored) this.evaluateScores();
    await this.persist();
    this.pushAll();
  }

  /**
   * Score mode: a caption that still matches the text two entries back means the
   * drawing carried the meaning, so the drawer and the captioner both score.
   */
  evaluateScores() {
    const st = this.state;
    const deltas = {};
    const albums = [];
    const noGuess = normalizeText(NO_GUESS);
    for (const book of st.books) {
      const hits = [];
      for (let j = 2; j < book.pages.length; j += 2) {
        const caption = book.pages[j];
        const source = book.pages[j - 2];
        if (!caption || !source) continue;
        if (caption.type !== 'text' || source.type !== 'text') continue;
        const want = normalizeText(source.text);
        const got = normalizeText(caption.text);
        if (!want || !got || got === noGuess || got !== want) continue;
        const drawer = book.pages[j - 1];
        hits.push({ index: j, drawer: drawer ? drawer.seat : null, captioner: caption.seat });
        if (drawer) deltas[drawer.seat] = (deltas[drawer.seat] || 0) + 1;
        deltas[caption.seat] = (deltas[caption.seat] || 0) + 1;
      }
      albums.push({ ownerSeat: book.ownerSeat, hits });
    }
    for (const key of Object.keys(deltas)) {
      st.scores[key] = (st.scores[key] || 0) + deltas[key];
    }
    st.lastScores = {
      deltas: st.seats.map((s) => ({
        seat: s.seat,
        points: deltas[s.seat] || 0,
        total: st.scores[s.seat] || 0,
      })),
      albums,
    };
  }

  async expire() {
    const st = this.state;
    if (st.phase === 'prompts') {
      if (st.mode === 'animation') {
        for (const s of st.seats) {
          if (!st.seedDrawings[s.seat]) {
            st.seedDrawings[s.seat] = { strokes: this.drafts[s.seat] || [], ar: 4 / 3 };
          }
        }
      } else {
        for (const s of st.seats) {
          if (!st.prompts[s.seat]) st.prompts[s.seat] = randomPrompt();
        }
      }
      await this.beginTurns();
      return;
    }
    if (st.phase === 'turn') {
      for (const s of st.seats) {
        const loc = this.pageForSeat(s.seat);
        if (loc && !loc.page.filled) this.fillPage(s.seat, loc.page);
      }
      await this.startTurn(st.turn + 1);
    }
  }

  async afterSubmit() {
    const st = this.state;
    if (st.phase === 'prompts') {
      const seeded = st.mode === 'animation'
        ? st.seats.every((s) => !!st.seedDrawings[s.seat])
        : st.seats.every((s) => !!st.prompts[s.seat]);
      if (seeded) {
        await this.beginTurns();
        return;
      }
    } else if (st.phase === 'turn') {
      const allDone = st.seats.every((s) => {
        const loc = this.pageForSeat(s.seat);
        return !loc || loc.page.filled;
      });
      if (allDone) {
        await this.startTurn(st.turn + 1);
        return;
      }
    }
    await this.persist();
    this.pushAll();
  }

  fillPage(seatNo, page) {
    if (page.kind === 'draw') {
      page.drawing = this.drafts[seatNo] || [];
    } else {
      page.text = NO_GUESS;
    }
    page.filled = true;
  }

  pageForSeat(seatNo) {
    const st = this.state;
    const count = st.seats.length;
    if (count < 2 || st.turn < 0) return null;
    const i = st.seats.findIndex((s) => s.seat === seatNo);
    if (i < 0) return null;
    const book = st.books[this.albumIndexFor(i, st.turn)];
    if (!book) return null;
    const index = st.turn + 1;
    const page = book.pages[index];
    if (!page) return null;
    return { book, page, index };
  }

  /* ---------------- bots ---------------- */

  dueBots() {
    const now = Date.now();
    for (const s of this.state.seats) {
      s.botDue = s.isBot ? now + 1200 + Math.random() * 2600 : 0;
    }
  }

  botAct(botSeat) {
    const st = this.state;
    if (st.phase === 'prompts') {
      if (st.mode === 'animation') {
        if (st.seedDrawings[botSeat]) return false;
        st.seedDrawings[botSeat] = { strokes: botDrawing(''), ar: 4 / 3 };
        return true;
      }
      if (st.prompts[botSeat]) return false;
      st.prompts[botSeat] = randomPrompt();
      return true;
    }
    if (st.phase !== 'turn') return false;
    const loc = this.pageForSeat(botSeat);
    if (!loc || loc.page.filled) return false;
    const previous = loc.book.pages[loc.index - 1];
    if (loc.page.kind === 'draw' && st.mode === 'animation') {
      const dx = (Math.random() - 0.5) * 0.06;
      const dy = (Math.random() - 0.5) * 0.06;
      loc.page.drawing = nudgeStrokes(previous && previous.drawing, dx, dy);
      loc.page.ar = (previous && previous.ar) || 4 / 3;
      loc.page.filled = true;
      return true;
    }
    if (loc.page.kind === 'draw') {
      const prompt = previous && previous.text ? previous.text : '';
      const askedAt = Number(loc.page.askedAt) || 0;
      const canAsk = this.getConnections().length > 0;
      if (canAsk && askedAt && Date.now() - askedAt < BOT_DRAW_PATIENCE) {
        const seat = st.seats.find((s) => s.seat === botSeat);
        if (seat) seat.botDue = Date.now() + 2000;
        return false;
      }
      loc.page.drawing = botDrawing(prompt);
      loc.page.ar = 4 / 3;
      delete loc.page.askedAt;
    } else {
      const source = loc.book.pages[loc.index - 2];
      const truth = source && source.text ? source.text : '';
      loc.page.text = truth && Math.random() < 0.5 ? truth : randomPrompt(truth);
    }
    loc.page.filled = true;
    return true;
  }

  /* ---------------- state plumbing ---------------- */

  isDone(seatNo) {
    const st = this.state;
    if (st.phase === 'prompts') {
      return st.mode === 'animation' ? !!st.seedDrawings[seatNo] : !!st.prompts[seatNo];
    }
    if (st.phase === 'turn') {
      const loc = this.pageForSeat(seatNo);
      return loc ? loc.page.filled : true;
    }
    return true;
  }

  publicState(seatNo) {
    const st = this.state;
    const me = st.seats.find((s) => s.seat === seatNo) || null;
    const isHost = seatNo != null && st.hostSeat === seatNo;
    return {
      phase: st.phase,
      mode: st.mode,
      hostSeat: st.hostSeat,
      settings: st.settings,
      turn: st.turn,
      totalTurns: this.relaySteps(),
      deadline: st.deadline,
      scores: st.seats.map((s) => ({ seat: s.seat, points: st.scores[s.seat] || 0 })),
      lastScores: st.mode === 'score' ? st.lastScores : null,
      seats: st.seats.map((s) => ({
        seat: s.seat,
        name: s.name,
        isBot: s.isBot,
        connected: s.connected,
        done: this.isDone(s.seat),
      })),
      you: me
        ? {
            seat: me.seat,
            name: me.name,
            isHost: st.hostSeat === me.seat,
            prompt: st.prompts[me.seat] || '',
          }
        : null,
      botJobs: isHost ? this.botJobs() : [],
      reveal:
        st.phase === 'reveal'
          ? {
              index: st.revealIndex,
              total: st.books.length,
              book: st.books[st.revealIndex] || null,
            }
          : null,
    };
  }

  /** Drawings the room still wants from a doodle planner, for a connected client to fill in. */
  botJobs() {
    const st = this.state;
    if (!st || st.phase !== 'turn' || st.mode === 'animation' || !st.botAi) return [];
    const jobs = [];
    for (const seat of st.seats) {
      if (!seat.isBot) continue;
      const loc = this.pageForSeat(seat.seat);
      if (!loc || loc.page.kind !== 'draw' || loc.page.filled || !loc.page.askedAt) continue;
      const previous = loc.book.pages[loc.index - 1];
      jobs.push({
        seat: seat.seat,
        turn: st.turn,
        prompt: previous && previous.text ? previous.text : '',
      });
    }
    return jobs;
  }

  assignmentFor(seatNo) {
    const st = this.state;
    if (st.phase === 'prompts') {
      if (st.mode === 'animation') {
        const seed = st.seedDrawings[seatNo];
        return {
          kind: 'draw',
          prompt: '',
          stageLabel: 'Frame 1',
          stageValue: 'Draw anything you like - it starts the loop',
          deadline: st.deadline,
          done: !!seed,
          mine: (seed && seed.strokes) || [],
          ar: (seed && seed.ar) || 4 / 3,
          draft: this.drafts[seatNo] || [],
        };
      }
      return {
        kind: 'prompt',
        deadline: st.deadline,
        done: !!st.prompts[seatNo],
        mine: st.prompts[seatNo] || '',
      };
    }
    if (st.phase !== 'turn') return null;
    const loc = this.pageForSeat(seatNo);
    if (!loc) return null;
    const previous = loc.book.pages[loc.index - 1];
    const deadline = st.deadline;
    if (loc.page.kind === 'draw') {
      const animation = st.mode === 'animation';
      const text = previous && previous.text ? previous.text : '';
      return {
        kind: 'draw',
        prompt: animation ? '' : text,
        stageLabel: animation ? 'Redraw it' : 'Draw this',
        stageValue: animation ? 'Copy the frame before, then move it a little' : `“${text || '…'}”`,
        reference: animation && previous && Array.isArray(previous.drawing) ? previous.drawing : null,
        deadline,
        done: loc.page.filled,
        mine: loc.page.drawing || [],
        ar: loc.page.ar || 4 / 3,
        draft: this.drafts[seatNo] || [],
      };
    }
    return {
      kind: 'guess',
      drawing: (previous && previous.drawing) || [],
      ar: (previous && previous.ar) || 4 / 3,
      deadline,
      done: loc.page.filled,
      mine: loc.page.text || '',
    };
  }

  pushAll() {
    if (!this.state) return;
    for (const conn of this.getConnections()) {
      const seatNo = this.connSeat.get(conn.id);
      if (seatNo == null) {
        conn.send({ type: 'state', state: this.publicState(null) });
        continue;
      }
      conn.send({ type: 'state', state: this.publicState(seatNo) });
      conn.send({ type: 'assignment', assignment: this.assignmentFor(seatNo) });
    }
  }

  persist() {
    return this.storage.put('state', this.state);
  }

  persistConns() {
    return this.storage.put('conns', [...this.connSeat.entries()]);
  }
}