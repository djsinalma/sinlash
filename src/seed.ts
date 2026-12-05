// Initial SINLASH content. Loaded into the Content database once, on first start.
// After that, everything is managed in the admin dashboard (/admin).

export interface SeedCategory {
  slug: string;
  name: string;
  classic: string[];
}

export const SEED_CATEGORIES: SeedCategory[] = [
  {
    slug: "berlin-after-dark",
    name: "Berlin After Dark",
    classic: [
      "The real reason the bouncer said no tonight",
      "The worst thing to shout when the bass drops",
      "A brand-new Berghain door policy rule nobody saw coming",
      "What you actually find in the darkroom at 6 AM",
      "The name of a techno track made entirely of U-Bahn sounds",
      "What your Späti guy knows about you that nobody else does",
      "The most Berlin way to get dumped",
      "A sign you have stayed at the afterhours way too long",
      "The secret password for the hottest illegal rave in Neukölln",
      "A Berlin Sunday ritual your mum must never find out about",
    ],
  },
  {
    slug: "party-animals",
    name: "Party Animals",
    classic: [
      "The worst possible song request to give a techno DJ",
      "What your group chat is called the morning after",
      "A cocktail name that should come with a legal warning",
      "The first thing you say when the club lights come on",
      "An excuse for leaving the party without saying goodbye",
      "The worst thing to find in your pocket the next morning",
      "A pre-party ritual that guarantees chaos",
      "What the toilet queue is really gossiping about",
      "The worst person to bump into on the dancefloor at 5 AM",
      "A brand-new dance move and the exact moment to use it",
    ],
  },
  {
    slug: "urban-culture",
    name: "Urban Culture",
    classic: [
      "A new street-style trend that should never leave Kreuzberg",
      "What the graffiti on your landlord's door really says",
      "The worst thing to say to a barista with a moustache",
      "A sneaker drop so exclusive you have to do this to get a pair",
      "The real reason your flatmate owns three e-scooters",
      "A vintage-shop item priced way too high for what it is",
      "A slogan for the most pretentious coffee shop in the city",
      "The worst possible name for a vegan döner place",
      "What your bike lock code says about your personality",
      "A city tour nobody asked for, but everyone needs",
    ],
  },
  {
    slug: "guilty-pleasures",
    name: "Guilty Pleasures",
    classic: [
      "The song you'd never admit is on your workout playlist",
      "Your 3 AM snack that deserves its own documentary",
      "A reality show you secretly want to star in",
      "The most embarrassing thing in your search history this week",
      "What you'd do if nobody could ever find out",
      "A guilty pleasure that should be an Olympic sport",
      "The real reason you're always late",
      "The worst thing to accidentally post on your main account",
      "Your toxic trait, but make it a superpower",
      "The thing you rewatch when you should be sleeping",
    ],
  },
  {
    slug: "messy-friends",
    name: "Messy Friends",
    classic: [
      "The worst thing to accidentally send to the group chat",
      "Your friend's red flag that everyone pretends not to see",
      "A text that should never be sent after midnight",
      "The worst wingman move of all time",
      "What your ex is definitely doing right now",
      "The worst possible opener on a dating app",
      "A situationship rule nobody agreed to but everyone follows",
      "The most chaotic way to announce you're single again",
      "The message you get from your friend at 4 AM",
      "A brutally honest name for your friendship group",
    ],
  },
  {
    slug: "main-character-energy",
    name: "Main Character Energy",
    classic: [
      "The title of the movie about your life",
      "Your walk-in song when you enter any room",
      "A completely unnecessary entrance at a house party",
      "The voiceover narrating your morning routine",
      "The award you'd accept with a 10-minute speech",
      "What your autobiography is called, chapter one included",
      "The plot twist in your love life nobody saw coming",
      "Your villain origin story in one sentence",
      "The line you say before walking away in slow motion",
      "The caption under your most dramatic selfie",
    ],
  },
];

// Roast prompts use {target} for the roasted player's name. Keep them about vibes and habits,
// never about identity, looks, health, background or anything sensitive.
export const SEED_ROASTS: string[] = [
  "Write {target}'s honest Google review as if they were a nightclub",
  "The real reason {target} is always last to leave the afterhours",
  "Write {target}'s brutally honest dating app bio",
  "What {target}'s DJ name would be, and why nobody books it",
  "The warning label {target} should come with",
  "What the bouncer whispers when {target} walks up to the door",
  "{target}'s secret talent that nobody asked for",
  "The worst possible job for {target}, and why they'd still apply",
  "What {target}'s Spotify Wrapped says about them",
  "The excuse {target} uses to cancel plans every single time",
  "{target}'s autobiography title",
  "What {target} is really doing in the toilet queue",
];

export const SEED_WILDCARDS: string[] = [
  "Your answer must sound like a luxury brand slogan.",
  "Include the word \"unfortunately\".",
  "Answer like a completely delusional person.",
  "Use exactly five words.",
  "Make it sound like a police report.",
  "Be unnecessarily dramatic.",
  "Write it like a breaking news headline.",
  "Answer like a disappointed parent.",
  "Every word must start with the same letter.",
  "Make it rhyme.",
  "Sound like a motivational speaker.",
  "Write it as a terrible pick-up line.",
  "Answer like a nature documentary narrator.",
  "Include a fake statistic.",
  "Sound like a horoscope.",
  "Write it like an angry restaurant review.",
  "Answer as if you are a very tired bouncer.",
  "Use at least one emoji, but only one.",
  "Make it sound like a terms and conditions clause.",
  "Write it as a question.",
  "Sound like a 2000s pop song chorus.",
  "Answer as if you are whispering a secret.",
  "Include the name of a vegetable.",
  "Write it like a LinkedIn post.",
];

export const DEFAULT_SETTINGS = {
  scoring: {
    pointsPerVote: 1,
    roundWinBonus: 2,
    wildcardBonus: 2,
    roastWinBonus: 3,
  },
  timers: {
    introSeconds: 5,
    writingSeconds: 60,
    roastWritingSeconds: 75,
    votingSeconds: 20,
    revealSeconds: 6,
    resultsSeconds: 10,
    decreeSeconds: 40,
  },
  game: {
    minPlayers: 3,
    maxPlayers: 10,
    maxAnswerLength: 140,
    promptsPerPlayer: 3,
  },
};

export type Settings = typeof DEFAULT_SETTINGS;
