export const SUGGESTIONS = [
  "A cat wearing a party hat",
  "A very slow race car",
  "A penguin on a skateboard",
  "A dragon who is late for work",
  "A pizza with everything on it",
  "A ghost stuck in a jar",
  "A giraffe at a tea party",
  "A dog walking a human",
  "A robot learning to dance",
  "A snail racing a turtle",
  "A fish in a raincoat",
  "A whale with a hat",
  "A very tall sandwich",
  "A jellyfish at a disco",
  "A turtle with a jetpack",
  "A duck in a business suit",
  "A hamster on a treadmill",
  "A frog in a teacup",
  "A llama wearing sunglasses",
  "A shark eating spaghetti",
  "A mouse lifting a dumbbell",
  "A pig flying a kite",
  "A robot walking a dog",
  "A koala in a tree house",
  "A seagull stealing chips",
  "A walrus on a bicycle",
  "A panda making pancakes",
  "A cat stuck in a tree",
  "A hippo in a swimming pool",
  "A dinosaur wearing socks",
  "A cow on a bicycle",
  "An owl reading a book",
  "A mermaid with a guitar",
  "A train full of cats",
  "A cactus with a hat",
  "A snail with a suitcase",
  "A bear eating honey",
  "A cloud raining on a cat",
  "A hot dog running away",
  "A donut with sprinkles",
];

export const SUBJECTS = [
  "A cat", "A dog", "A penguin", "A dragon", "A ghost", "A giraffe", "A robot",
  "A snail", "A turtle", "A fish", "A whale", "A jellyfish", "A duck", "A hamster",
  "A frog", "A llama", "A shark", "A mouse", "A pig", "A koala", "A seagull",
  "A walrus", "A panda", "A hippo", "A dinosaur", "A cow", "An owl", "A mermaid",
  "A cactus", "A bear", "A pigeon", "A raccoon", "A crab", "A sloth", "A moose",
  "A capybara", "A wizard", "A pirate", "A knight", "A toaster", "A potato",
  "A broccoli stalk", "A slice of pizza", "A hot dog", "A donut", "A teacup",
];

export const ACTIONS = [
  "wearing a party hat",
  "on a skateboard",
  "who is late for work",
  "stuck in a jar",
  "at a tea party",
  "walking a human",
  "learning to dance",
  "racing a turtle",
  "in a raincoat",
  "with a jetpack",
  "in a business suit",
  "on a treadmill",
  "in a teacup",
  "wearing sunglasses",
  "eating spaghetti",
  "lifting a dumbbell",
  "flying a kite",
  "making pancakes",
  "in a swimming pool",
  "wearing socks",
  "on a unicycle",
  "reading a tax return",
  "playing the saxophone",
  "arguing with a mirror",
  "doing yoga",
  "trying to parallel park",
  "hiding in a laundry basket",
  "applying for a loan",
  "hosting a cooking show",
  "judging a talent contest",
  "lost in IKEA",
  "surfer-dude style",
  "paying for groceries with beans",
  "taking a selfie",
  "building a fort out of pillows",
  "running from a meatball",
  "commuting in the rain",
  "napping on a cloud",
  "conducting an orchestra",
  "stealing someone's fries",
];

export const TWISTS = [
  "",
  ", dramatically",
  ", in slow motion",
  ", looking deeply offended",
  ", with zero regrets",
  ", during a thunderstorm",
  ", on Mars",
  ", while holding a mug",
  ", at 3 AM",
  ", like it's a sport",
  ", in black and white",
  ", with tiny arms",
];

const RECENT_HISTORY = [];
const MAX_HISTORY = 250;

function pickOne(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Generates a fresh prompt by mixing base suggestions with combinatorial templates.
 * 46 * 40 * 12 = 22,080+ possible combinations.
 */
export function generateSuggestion() {
  if (Math.random() < 0.15) {
    return pickOne(SUGGESTIONS);
  }
  return `${pickOne(SUBJECTS)} ${pickOne(ACTIONS)}${pickOne(TWISTS)}`;
}

export function randomSuggestion(exclude) {
  for (let i = 0; i < 30; i++) {
    const pick = generateSuggestion();
    if (pick !== exclude && !RECENT_HISTORY.includes(pick)) {
      RECENT_HISTORY.push(pick);
      if (RECENT_HISTORY.length > MAX_HISTORY) {
        RECENT_HISTORY.shift();
      }
      return pick;
    }
  }
  return generateSuggestion();
}

/** Themed prompt packs. Guests get the classic mix; signed-in hosts can unlock the rest in the shop. */
export const PROMPT_PACK_BANKS = {
  default: SUGGESTIONS,
  gaming: [
    "A noob camping in a bush",
    "A speedrunner missing a jump",
    "A boss fight in a kitchen",
    "A laggy wizard casting a spell",
    "A loot box that bites back",
    "A pixelated hero on a horse",
    "A rage quit in slow motion",
    "A potion made of socks",
    "A respawn point at a bus stop",
    "A final boss doing a dance emote",
    "A Minecraft creeper in a birthday hat",
    "A game controller eating pizza",
    "A NPC with a secret quest",
    "A speedboat in a racing game",
    "A trophy made of cheese",
  ],
  unhinged: [
    "A goose filing a lawsuit",
    "A toaster with commitment issues",
    "A haunted microwave on strike",
    "A vacuum cleaner at a wedding",
    "A fridge writing a memoir",
    "A raccoon running a pyramid scheme",
    "A crab doing your taxes",
    "A pigeon giving a TED talk",
    "A sock puppet in therapy",
    "A banana on a roller coaster",
    "A horse disguised as a bicycle",
    "A potato winning an Oscar",
    "A ghost who cannot open doors",
    "A sheep in charge of a bank",
    "A stapler falling in love",
  ],
  movies: [
    "A shark in a storm on a boat",
    "A wizard school exam gone wrong",
    "A dinosaur escaping a theme park",
    "A secret agent eating noodles",
    "A spaceship stuck in traffic",
    "A pirate looking for Wi-Fi",
    "A superhero doing laundry",
    "A robot from the future learning to dance",
    "A jungle explorer finding a cat",
    "A time traveller meeting their past self",
    "A detective questioning a duck",
    "A princess rescuing a dragon",
    "A spy hanging from a ceiling",
    "A race car flipping in slow motion",
    "A giant monster attacking a bakery",
  ],
  animals: [
    "A capybara in a hot spring",
    "A penguin sliding into a snowball",
    "A cat ignoring its own name",
    "A dog stealing a whole cake",
    "A raccoon washing a phone",
    "An owl at a coffee shop",
    "A squirrel in a bank heist",
    "A hedgehog carrying a backpack",
    "A parrot gossiping on a phone",
    "A sloth running a marathon",
    "A hippo in a ballet tutu",
    "A fox jumping over a fence",
    "A bee who is scared of flowers",
    "A polar bear ordering ice cream",
    "A turtle stuck in a revolving door",
  ],
  food: [
    "A pizza delivery rocket",
    "A burger with a crown",
    "A sandwich running with a briefcase",
    "A snowman made of ice cream",
    "A taco doing karate",
    "A pancake flipping itself",
    "A donut in a police uniform",
    "A spaghetti roller coaster",
    "A watermelon at the beach",
    "A cupcake with a beard",
    "A hot dog winning a race",
    "A bowl of soup reading a book",
  ],
  school: [
    "A pencil winning a trophy",
    "A backpack overflowing with homework",
    "A teacher riding a segway",
    "A math book afraid of numbers",
    "A science experiment gone huge",
    "A school bus on the moon",
    "A locker full of spaghetti",
    "A chalk drawing coming alive",
    "A report card eating a sandwich",
    "A principal dancing in the hallway",
    "An apple giving a presentation",
    "A classroom of penguins taking a test",
  ],
  travel: [
    "A suitcase that refuses to pack",
    "A map leading to a fridge",
    "A plane with a propeller hat",
    "A tourist lost in a corn maze",
    "A lighthouse on a skateboard",
    "A train full of llamas",
    "A beach towel on a mountain",
    "A passport with googly eyes",
    "A taxi driven by a duck",
    "A postcard from the moon",
    "A backpack exploring a cave",
    "A boat floating through the clouds",
  ],
  sports: [
    "A goalie made of jelly",
    "A basketball playing hopscotch",
    "A cyclist with square wheels",
    "A tennis racket catching a fish",
    "A runner racing a snail",
    "A skateboard doing a backflip",
    "A referee blowing a kazoo",
    "A swimming pool on a roof",
    "A bowling ball afraid of pins",
    "A trophy lifting a weight",
    "A hockey puck with sunglasses",
    "A soccer ball at a library",
  ],
  fantasy: [
    "A dragon learning to bake",
    "A wizard with a broken wand",
    "A knight afraid of the dark",
    "A castle built from books",
    "A unicorn stuck in traffic",
    "A fairy who forgot her wings",
    "A troll guarding a lemonade stand",
    "A princess with a toolbox",
    "A potion that turns things tiny",
    "A sword fight with pool noodles",
    "A griffin eating pancakes",
    "A dungeon with a welcome mat",
  ],
  scifi: [
    "An alien taking a driving test",
    "A robot who loves gardening",
    "A spaceship with a flat tire",
    "A time machine stuck on Monday",
    "A moon base having a bake sale",
    "A hologram losing its signal",
    "A laser sword cutting a sandwich",
    "A clone arguing with itself",
    "A satellite taking a selfie",
    "A jetpack running out of batteries",
    "An astronaut walking a space dog",
    "A portal opening in a fridge",
  ],
  spooky: [
    "A ghost who cannot boo",
    "A vampire ordering garlic bread",
    "A mummy tangled in a scarf",
    "A witch with a flat broom tire",
    "A skeleton doing a puzzle",
    "A haunted toaster at midnight",
    "A werewolf getting a haircut",
    "A pumpkin carving itself",
    "A zombie at a job interview",
    "A bat with a bedtime story",
    "A spider knitting a sweater",
    "A ghost train full of skeletons",
  ],
  myth: [
    "Zeus losing his lightning bolt",
    "A minotaur lost in a maze",
    "Poseidon riding a seahorse",
    "A phoenix with a water bottle",
    "A sphinx telling bad jokes",
    "Hercules taking out the trash",
    "A pegasus wearing a scarf",
    "A cyclops looking for glasses",
    "Medusa getting a makeover",
    "A hydra ordering one ice cream",
    "A centaur at a skate park",
    "A genie with small wishes",
  ],
  cosmic: [
    "A comet with a long scarf",
    "A planet learning to juggle",
    "A black hole eating snacks",
    "A rocket giving a speech",
    "A constellation shaped like a duck",
    "A star taking a nap",
    "A UFO parked badly",
    "An astronaut fishing for stars",
    "A galaxy inside a jar",
    "A meteor late for a party",
    "A telescope looking at Earth",
    "The moon with a mustache",
  ],
};

export function suggestionForPack(packKey, exclude) {
  const bank = PROMPT_PACK_BANKS[packKey] || SUGGESTIONS;
  for (let i = 0; i < 20; i++) {
    const pick = bank[Math.floor(Math.random() * bank.length)];
    if (pick !== exclude) return pick;
  }
  return bank[0];
}

export function promptBankForPack(packKey) {
  return PROMPT_PACK_BANKS[packKey] || SUGGESTIONS;
}
