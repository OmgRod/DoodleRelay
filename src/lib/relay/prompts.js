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

export function randomSuggestion(exclude) {
  for (let i = 0; i < 12; i++) {
    const pick = SUGGESTIONS[Math.floor(Math.random() * SUGGESTIONS.length)];
    if (pick !== exclude) return pick;
  }
  return SUGGESTIONS[0];
}