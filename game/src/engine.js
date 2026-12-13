// MOONLIT TIDE MARKET — pure engine (no DOM). Imported by the browser game
// and by tools/verify.mjs, so the simulation gate tests the real rules.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ZONES = [
  { id: 'shallow', name: 'SHALLOW REEF', depth: '5 m', luck: 0 },
  { id: 'kelp', name: 'KELP FOREST', depth: '25 m', luck: 4 },
  { id: 'abyss', name: 'ABYSSAL TRENCH', depth: '90 m', luck: 9 },
];

export const BAITS = [
  { id: 'worm', name: 'MOON WORM', icon: '🪱', luck: 0, note: 'steady' },
  { id: 'shrimp', name: 'LANTERN SHRIMP', icon: '🦐', luck: 6, note: 'rarer' },
  { id: 'lure', name: 'GLOW LURE', icon: '✨', luck: 12, note: 'epic hunter' },
];

export const RARITIES = ['Common', 'Rare', 'Epic', 'Legendary'];
export const RARITY_COLORS = ['#b8e6c8', '#4fc3ff', '#c77dff', '#ffd23f'];
// flat coins + coins per kg, by rarity index
const VALUE = [[14, 10], [36, 22], [90, 45], [240, 90]];
const SCORE_BONUS = [10, 60, 220, 700];

// 18 species, 6 per zone: 2 Common, 2 Rare, 1 Epic, 1 Legendary each.
// shape: body length/height ratio, pattern: stripes|spots|plain|glow
const S = (name, zone, rarity, minKg, maxKg, c1, c2, pattern, ratio) =>
  ({ name, zone, rarity, minKg, maxKg, c1, c2, pattern, ratio });
export const SPECIES = [
  S('Moon Minnow', 0, 0, 0.3, 1.2, '#9fd8e8', '#3d7ea6', 'stripes', 2.6),
  S('Coral Sardine', 0, 0, 0.4, 1.6, '#ffb59d', '#e2603f', 'spots', 2.4),
  S('Lantern Perch', 0, 1, 0.8, 3.0, '#ffe08a', '#e08a1e', 'stripes', 2.0),
  S('Pearl Snapper', 0, 1, 1.0, 4.2, '#f6c8e0', '#b84f8e', 'spots', 1.9),
  S('Tideglass Koi', 0, 2, 2.0, 7.0, '#b8fff2', '#1e9e8a', 'glow', 2.2),
  S('Sunken Crown Ray', 0, 3, 6.0, 18.0, '#ffe9a3', '#c9930a', 'glow', 1.5),
  S('Ribbon Eel', 1, 0, 0.5, 2.0, '#a8e6a1', '#3f8e4d', 'stripes', 3.4),
  S('Mossback Bass', 1, 0, 0.9, 3.6, '#cde6a1', '#5d7a2e', 'spots', 2.0),
  S('Jade Seahorse', 1, 1, 0.4, 1.4, '#8affd1', '#0f9e6e', 'plain', 1.4),
  S('Velvet Grouper', 1, 1, 2.0, 8.0, '#d1a8ff', '#6d3fb8', 'spots', 1.8),
  S('Emerald Kelp Shark', 1, 2, 5.0, 16.0, '#7dffb0', '#0b7a4b', 'stripes', 2.8),
  S('Elder Kelp Leviathan', 1, 3, 12.0, 34.0, '#d8ffb0', '#4d8e0b', 'glow', 2.6),
  S('Gloom Anchovy', 2, 0, 0.3, 1.0, '#a8b8e8', '#3f4d8e', 'plain', 2.6),
  S('Ash Lanternfish', 2, 0, 0.5, 1.8, '#cfd8dc', '#546e7a', 'glow', 2.2),
  S('Violet Viperfish', 2, 1, 1.0, 4.0, '#c8a8ff', '#5e35b1', 'stripes', 2.8),
  S('Crystal Fangtooth', 2, 1, 1.5, 5.5, '#b3e5fc', '#0277bd', 'spots', 2.0),
  S('Nebula Angler', 2, 2, 3.0, 11.0, '#f8a8ff', '#7b1fa2', 'glow', 1.7),
  S('Moon-Eater Leviathan', 2, 3, 15.0, 45.0, '#fff3b0', '#8e24aa', 'glow', 2.7),
];

export const UPGRADES = [
  { id: 'rod', name: 'ROD', icon: '🎣', note: 'reels faster', costs: [200, 600, 1400, 2800] },
  { id: 'line', name: 'LINE', icon: '🧵', note: 'tension rises slower', costs: [200, 600, 1400, 2800] },
  { id: 'lure', name: 'LURE', icon: '🪝', note: 'luck for rare fish', costs: [220, 650, 1500, 3000] },
];
export const MAX_LEVEL = 5;

// Pick the fish that bites. luck = zone + bait + lure upgrade shifts weight
// from Common toward Rare/Epic/Legendary.
export function pickFish(rng, zoneIdx, baitIdx, lureLevel = 1) {
  const luck = ZONES[zoneIdx].luck + BAITS[baitIdx].luck + (lureLevel - 1) * 5;
  const weights = [
    Math.max(30, 60 - luck * 0.55),
    26 + luck * 0.28,
    10.5 + luck * 0.2,
    3.5 + luck * 0.07,
  ];
  let roll = rng() * weights.reduce((a, b) => a + b, 0);
  let rarity = 0;
  while (roll > weights[rarity]) { roll -= weights[rarity]; rarity++; }
  const pool = SPECIES.filter(s => s.zone === zoneIdx && s.rarity === rarity);
  const sp = pool[Math.floor(rng() * pool.length)];
  // weight skewed toward small, occasional whopper
  const t = Math.pow(rng(), 1.6);
  const kg = +(sp.minKg + (sp.maxKg - sp.minKg) * t).toFixed(1);
  const [flat, perKg] = VALUE[rarity];
  const value = Math.round(flat + perKg * kg);
  const score = value + SCORE_BONUS[rarity];
  return { species: sp, name: sp.name, rarity, kg, value, score };
}

export function biteDelay(rng) { return 0.8 + rng() * 1.7; } // 0.8–2.5 s
export const HOOK_WINDOW = 1.0; // seconds to react to "!"

// Fight state machine, stepped with dt seconds. holding = reel button held.
// Forgiving by design: hold to gain line but tension climbs (faster during a
// surge); release to bleed tension while the fish takes a little line back.
export function createFight(rng, fish, levels = { rod: 1, line: 1, lure: 1 }) {
  return {
    fish, levels,
    distance: 80,           // metres of line out; 0 = landed
    tension: 18,            // 0–100; 100 = line snaps
    surge: 0,               // seconds of surge remaining
    nextSurge: 1.0 + rng() * 1.4,
    time: 0, done: false, caught: false,
    rng,
  };
}

export function stepFight(f, dt, holding) {
  if (f.done) return f;
  f.time += dt;
  const strength = 0.75 + f.fish.rarity * 0.28 + Math.min(0.5, f.fish.kg / 40);
  const reelRate = 20 + (f.levels.rod - 1) * 4;
  const lineFactor = 1 + (f.levels.line - 1) * 0.35;
  if (f.surge > 0) f.surge -= dt;
  else {
    f.nextSurge -= dt;
    if (f.nextSurge <= 0) { f.surge = 0.65 + f.rng() * 0.4; f.nextSurge = 1.3 + f.rng() * 1.3; }
  }
  const surging = f.surge > 0;
  if (holding) {
    f.distance -= reelRate * dt * (surging ? 0.35 : 1);
    f.tension += ((surging ? 52 : 27) * strength / lineFactor) * dt;
  } else {
    f.tension -= 46 * dt;
    f.distance += (surging ? 7 : 1.6) * dt;
  }
  f.tension = Math.max(0, f.tension);
  f.distance = Math.min(95, f.distance);
  if (f.tension >= 100) { f.done = true; f.caught = false; }
  else if (f.distance <= 0) { f.done = true; f.caught = true; f.distance = 0; }
  return f;
}

// Simple hold/release strategy used by the verify gate (and a hint that the
// fight is winnable by a human watching the meter).
export function botHolding(f) { return f.tension < 55; }

export function dailyTarget(rng, day) {
  const kinds = [
    { kind: 'catch', n: 5 + day, label: `Catch ${5 + day} fish` },
    { kind: 'coins', n: 250 + day * 80, label: `Earn ${250 + day * 80} coins` },
    { kind: 'epic', n: 1, label: 'Catch 1 Epic or better' },
  ];
  return kinds[Math.floor(rng() * kinds.length)];
}

export function upgradeCost(id, level) {
  if (level >= MAX_LEVEL) return null;
  return UPGRADES.find(u => u.id === id).costs[level - 1];
}
