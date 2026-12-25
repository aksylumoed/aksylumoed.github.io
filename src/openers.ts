// Opening lines for the voice agent on /lab/, one pool per artwork.
// agent.ts picks one at random and passes it as the {{opener}} dynamic variable,
// which is the agent's whole first message. They are spoken exactly as written,
// so they follow the persona by hand: offhand, short, light on dialect (at most
// one word, mostly none), only what's visible or the size, no claims about meaning.
// Keys are artwork ids from constants.ts.

export const OPENERS: Record<string, string[]> = {
  '8': [
    "Huh. Big one, this. Taller than you, probably.",
    "That grid behind the figure's so faint. Took me a while to see it.",
    "Always end up looking at the poster on the wall in this one.",
  ],
  '12': [
    "This one looks like it's been through something, innit.",
    "All that wear on it. Still gets me.",
  ],
  '16': [
    "Just blue pen, this lot. Fifty-six of them.",
    "You can flip through these, up and down. Some wild drawings in there.",
  ],
  '5': [
    "That red scarf. Hard to look anywhere else.",
    "Just a chair and a scarf on a string. Can't stop looking at it.",
  ],
  '18': [
    "Monkeys. Love this one, still.",
    "Feels like early morning in here, all that mist.",
  ],
  '11': [
    "Blue lines on metal. Quiet one, this.",
    "Like the way those lines sit on the grey.",
  ],
  '2': [
    "Just a bit of a building, floating there.",
    "Lot of white around that building.",
  ],
  '15': [
    "That red swirl. Took me ages to see two people in it.",
    "Everything's pencil except that red. Mad.",
  ],
  '3': [
    "Containers. Never thought I'd look at containers this long.",
    "Bunch of containers. Stays with you, somehow.",
  ],
  '9': [
    "That strip of sky cutting through. Gets me every time.",
    "Looks like a whole city came apart, this.",
  ],
  '14-1': [
    "Tiny, this one. Twelve centimetres.",
    "Smallest thing here. Easy to miss in person.",
  ],
  '4': [
    "Three metres of this in real life. Rah.",
    "Could stand here all day finding new bits in this one.",
  ],
  '13-1': [
    "All that orange. And that little bird.",
    "Look at the window shadows on the floor.",
  ],
  '13-2': [
    "That pale shape in the middle. Still can't decide what it is.",
    "All grey, this one. Takes a minute.",
  ],
  '17': [
    "That arm grabbing them. Bit intense.",
    "The sketch on the right's so faint. Almost missed it.",
  ],
  '6': [
    "That white sun behind the figure. Huge.",
    "Spotted the little green mask at the bottom?",
  ],
  '10': [
    "Easy to walk past this one.",
    "Quietest thing in the room, this.",
  ],
  '19': [
    "Seven of them, just standing there.",
    "Love that sky behind them.",
  ],
};

// For any work without its own pool
const FALLBACK = [
  "Hm.",
  "Been stuck on this one a while, still.",
];

const LAST_KEY = 'agentLastOpener';

// A random opener for this work, avoiding the one used last time on this device
export function pickOpener(artworkId: string | undefined): string {
  const pool = (artworkId && OPENERS[artworkId]) || FALLBACK;
  let last: string | null = null;
  try { last = localStorage.getItem(LAST_KEY); } catch { /* storage unavailable */ }
  const choices = pool.length > 1 ? pool.filter(line => line !== last) : pool;
  const line = choices[Math.floor(Math.random() * choices.length)];
  try { localStorage.setItem(LAST_KEY, line); } catch { /* ignore */ }
  return line;
}
