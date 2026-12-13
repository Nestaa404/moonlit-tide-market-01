// Simulation gate: drives the pure engine (game/src/engine.js) through
// thousands of casts across seeds/zones/baits with a hold/release bot.
// Asserts: rarity distribution sane, no soft-lock, coins never negative,
// upgrades affordable from ordinary selling.
import {
  makeRng, pickFish, biteDelay, createFight, stepFight, botHolding,
  RARITIES, upgradeCost, UPGRADES,
} from '../game/src/engine.js';

let casts = 0, landed = 0, snapped = 0, maxFight = 0;
const rarityCount = [0, 0, 0, 0];
const speciesSeen = new Set();
let totalValue = 0;

for (let seed = 1; seed <= 60; seed++) {
  const rng = makeRng(seed * 7919 + 13);
  const levels = { rod: 1 + (seed % 3), line: 1 + (seed % 2), lure: 1 + (seed % 4) };
  for (let i = 0; i < 50; i++) {
    const zone = i % 3, bait = (i + seed) % 3;
    const fish = pickFish(rng, zone, bait, levels.lure);
    const delay = biteDelay(rng);
    if (!(delay >= 0.8 && delay <= 2.5)) throw new Error(`bite delay out of range: ${delay}`);
    if (!(fish.kg > 0 && fish.value > 0 && fish.score > 0)) throw new Error('bad fish values');
    casts++; rarityCount[fish.rarity]++; speciesSeen.add(fish.name);
    const fight = createFight(rng, fish, levels);
    let steps = 0;
    while (!fight.done) {
      stepFight(fight, 1 / 60, botHolding(fight));
      if (++steps > 60 * 60) throw new Error(`soft-lock: fight seed=${seed} i=${i} fish=${fish.name}`);
      if (fight.tension < 0 || fight.distance < 0) throw new Error('negative tension/distance');
    }
    maxFight = Math.max(maxFight, fight.time);
    if (fight.caught) { landed++; totalValue += fish.value; } else snapped++;
  }
}

// Economy: a fresh player fishes/sells/buys greedily for 6 simulated days
// (300 s day ≈ 18 casts) and must afford upgrades without coins going negative.
let coins = 20, bought = 0, earned = 0;
const levels = { rod: 1, line: 1, lure: 1 };
{
  const rng = makeRng(4242);
  for (let day = 0; day < 6; day++) {
    let basket = 0;
    for (let i = 0; i < 18; i++) {
      const fish = pickFish(rng, i % 3, (i + day) % 3, levels.lure);
      const fight = createFight(rng, fish, levels);
      let guard = 0;
      while (!fight.done && ++guard < 3600) stepFight(fight, 1 / 60, botHolding(fight));
      if (fight.caught) basket += fish.value;
    }
    coins += basket; earned += basket;
    for (const u of UPGRADES) {
      let cost = upgradeCost(u.id, levels[u.id]);
      while (cost !== null && coins >= cost) {
        coins -= cost; levels[u.id]++; bought++;
        if (coins < 0) throw new Error('coins went negative');
        cost = upgradeCost(u.id, levels[u.id]);
      }
    }
  }
}
// One ordinary day of shallow common fishing must roughly cover a first upgrade.
const firstUpgrade = Math.min(...UPGRADES.map(u => upgradeCost(u.id, 1)));
const avgCatchValue = totalValue / Math.max(1, landed);

const pct = rarityCount.map(c => (100 * c / casts).toFixed(1) + '%').join(' / ');
console.log(`casts=${casts} landed=${landed} (${(100 * landed / casts).toFixed(1)}%) snapped=${snapped} maxFight=${maxFight.toFixed(1)}s`);
console.log(`rarity Common/Rare/Epic/Legendary = ${rarityCount.join(' / ')}  (${pct})`);
console.log(`species seen=${speciesSeen.size}/18  avg landed value=${avgCatchValue.toFixed(0)} coins`);
console.log(`economy: 6 days earned=${earned} coins, upgrades bought=${bought}, levels=${JSON.stringify(levels)}, coins left=${coins}, first upgrade=${firstUpgrade}`);

const checks = [
  ['casts >= 500', casts >= 500],
  ['landed rate 70-100%', landed / casts >= 0.7],
  ['all 18 species reachable', speciesSeen.size === 18],
  ['rarity order Common>Rare>Epic>Legendary',
    rarityCount[0] > rarityCount[1] && rarityCount[1] > rarityCount[2] && rarityCount[2] > rarityCount[3]],
  ['legendary present but rare (<12%)', rarityCount[3] > 0 && rarityCount[3] / casts < 0.12],
  ['no fight over 60s (no soft-lock)', maxFight < 60],
  ['upgrades bought from selling (>=4 in 6 days)', bought >= 4],
  ['coins never negative', coins >= 0],
  ['first upgrade within ~3 avg catches', firstUpgrade <= avgCatchValue * 3],
];
let ok = true;
for (const [name, pass] of checks) { console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`); if (!pass) ok = false; }
console.log(ok ? 'VERIFY PASS' : 'VERIFY FAIL');
process.exit(ok ? 0 : 1);
