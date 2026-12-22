import random
from collections import deque

SUGGESTIONS = [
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
]

SUBJECTS = [
    "A cat", "A dog", "A penguin", "A dragon", "A ghost", "A giraffe", "A robot",
    "A snail", "A turtle", "A fish", "A whale", "A jellyfish", "A duck", "A hamster",
    "A frog", "A llama", "A shark", "A mouse", "A pig", "A koala", "A seagull",
    "A walrus", "A panda", "A hippo", "A dinosaur", "A cow", "An owl", "A mermaid",
    "A cactus", "A bear", "A pigeon", "A raccoon", "A crab", "A sloth", "A moose",
    "A capybara", "A wizard", "A pirate", "A knight", "A toaster", "A potato",
    "A broccoli stalk", "A slice of pizza", "A hot dog", "A donut", "A teacup",
]

ACTIONS = [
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
]

TWISTS = [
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
]

MAX_HISTORY = 250
_recent_history: deque[str] = deque(maxlen=MAX_HISTORY)


def normalize_prompt(prompt: str) -> str:
    return " ".join((prompt or "").lower().split()).strip()


def iter_all_prompts() -> list[str]:
    prompts: list[str] = []
    seen: set[str] = set()

    for p in SUGGESTIONS:
        key = normalize_prompt(p)
        if key and key not in seen:
            seen.add(key)
            prompts.append(p)

    for subject in SUBJECTS:
        for action in ACTIONS:
            for twist in TWISTS:
                p = f"{subject} {action}{twist}"
                key = normalize_prompt(p)
                if key not in seen:
                    seen.add(key)
                    prompts.append(p)

    return prompts


def generate_suggestion(rng: random.Random = random) -> str:
    if rng.random() < 0.15:
        return rng.choice(SUGGESTIONS)
    return f"{rng.choice(SUBJECTS)} {rng.choice(ACTIONS)}{rng.choice(TWISTS)}"


def random_suggestion(exclude: str | None = None, rng: random.Random = random) -> str:
    for _ in range(30):
        pick = generate_suggestion(rng)
        if pick != exclude and pick not in _recent_history:
            _recent_history.append(pick)
            return pick
    return generate_suggestion(rng)
