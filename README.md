# 🌙 Moonlit Tide Market

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/Nestaa404/moonlit-tide-market-01/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/Nestaa404/moonlit-tide-market-01/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)

**Night fishing at the floating lantern pier.** A cross-section of moonlit
water: a lantern-lit pier and floating market stall on the surface, and three
labelled depth zones below — **Shallow Reef (5 m)**, **Kelp Forest (25 m)** and
the **Abyssal Trench (90 m)** — each with its own fish.

## How to play

1. **Pick a depth** (buttons, clicking a zone label, or keys `1`/`2`/`3`) and a
   **bait** — Moon Worm (steady), Lantern Shrimp (rarer), Glow Lure (epic
   hunter). Deeper water and better bait shift the odds toward rare fish.
2. **Cast:** hold `Space` or the CAST button to charge the power meter, release
   to throw.
3. **Hook:** when the big **!** appears, click / press `Space` inside the
   one-second window. Too early or too late and the fish is gone.
4. **Reel fight:** hold to gain line, but tension climbs — fastest while the
   fish **surges**. Release to bleed tension back into the green. Fill the
   meter to 100 and the line snaps; bring the fish to the pier to land it.
5. **Sell & upgrade** at the Tide Market (`M`): basket → coins → better
   **Rod** (reels faster), **Line** (tension rises slower) and **Lure** (luck).
6. Fill the **Fishdex** (`F`): 18 species, 6 per zone, Common → Legendary.
   Each 5-minute day has a target (catches / coins / an Epic); the day ends
   with a summary of *what the day was worth* and your catch log.

Keys: `Space` cast/hook/reel · `1/2/3` depth · `B` bait · `M` market ·
`F` fishdex · `P` pause · `R` restart. Click the **SEED** box in the HUD to
type a seed — species, weights, bite times and fight surges are all seeded
and deterministic. Sound is simple WebAudio (🔊 button mutes).

## The 18 species

| Zone | Common | Rare | Epic | Legendary |
|---|---|---|---|---|
| Shallow Reef | Moon Minnow, Coral Sardine | Lantern Perch, Pearl Snapper | Tideglass Koi | Sunken Crown Ray |
| Kelp Forest | Ribbon Eel, Mossback Bass | Jade Seahorse, Velvet Grouper | Emerald Kelp Shark | Elder Kelp Leviathan |
| Abyssal Trench | Gloom Anchovy, Ash Lanternfish | Violet Viperfish, Crystal Fangtooth | Nebula Angler | Moon-Eater Leviathan |

Rarity drives weight, coin value and score. Over 3,000 simulated casts the
mix is roughly 50% Common / 32% Rare / 14% Epic / 4% Legendary (deeper zones
and better bait/lure shift it upward).

## Run it

Static, offline, no dependencies — serve `game/` and open it:

```sh
cd game && python3 -m http.server 8080   # then open http://localhost:8080
```

Screenshot staging states: `?shot=cover|spots|dex|result&seed=7`
(see `shots.json`).

## Verify / playtest

```sh
node tools/verify.mjs    # 3,000-cast engine simulation: rarity mix, no soft-locks, economy
node tools/playtest.mjs  # headless Chromium, real clicks/keys: cast→hook→reel→sell→upgrade→dex
```

The pure rules live in `game/src/engine.js` (no DOM), shared by the browser
game and the simulation gate.

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

copies `game/` + `screenshots/` to the output directory and writes
`dossier.json` with the vendored make.fun library (`vendor/makefun-game.ts`).
Two runs produce byte-identical output.

## License

MIT — see `LICENSE`.
