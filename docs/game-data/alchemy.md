# Alchemy (World 2)

What the Save says about the **Particle upgrades** of a day. Read by `src/parsers/particle-upgrades.ts` for the dashboard's daily tile (`src/shared/daily-allowance.ts`). The rest of Alchemy (bubbles, vials, cauldrons, prisma bubbles) is not in this doc yet, though `src/parsers/alchemy.ts` reads some of it; the research is on the branches named below. Format: [README](README.md).

## Sources

- **N.js**: the installed Steam game's `resources/app.asar`, `distBuild/static/game/N.js` (dated 2026-12-20, md5 `48f9e379c345e799b2f119a39b58f375`), read on 2026-12-25 for #633.
- **ITB**: IdleonToolbox at commit `e0840eadb4`, for the achievement's name.
- The write-up is on the branch `research/alchemy-bubbles-save-and-formulas`.

Nothing here was checked in the running game.

## Fields

| Key                 | Type / unit | Meaning                                                                                                | How we know | Confidence | Checked    |
| ------------------- | ----------- | ------------------------------------------------------------------------------------------------------ | ----------- | ---------- | ---------- |
| `OptLacc[135]`      | int         | Particle upgrades left today. The daily reset sets it to [the number a day](#particle-upgrades)        | N.js        | game code  | 2026-12-25 |
| `Atoms[4]`          | int, level  | Boron atom: opens Particle upgrades at level 1, and gives 2 a day for each level                       | N.js        | game code  | 2026-12-25 |
| `AchieveReg[293]`   | int         | `-1` once the achievement is done: 10 more a day. Its name, "All Hail Purrmep", is ITB's               | N.js        | game code  | 2026-12-25 |
| `AchieveReg`, other | -           | Not mapped                                                                                             | -           | unknown    | -          |
| `Holes[11][65..70]` | number      | The six Gambit times, for Gambit bonus 13: [construction.md](construction.md#fields-of-other-features) | N.js        | game code  | 2026-12-25 |

**Left out of the Sample Save**: `OptLacc`, as it holds purchases, and `AchieveReg`, until it is trimmed again from a raw Save. Both stay `unknown` in the [key index](README.md#the-sample-save). A test that needs one puts a made-up value in.

## Particle upgrades

All of this is game code.

- **A day**: `(2 x Atoms[4] + 10 with achievement 293) x 2 with Gambit bonus 13`.
- **Gambit bonus 13** is on from `2,000 + 50,400 x 1.26^13`, about 1,019,000, Gambit points. The points before their multiplier are in [construction.md](construction.md) (Gambit bonus 9). The multiplier is 1 or more, so enough points without it prove the bonus, and no points at all prove it off. In between it is **unknown**, and so is the number a day.
- **The reset** is the daily one, `TimeAway.ShopRestock` ([research.md](research.md)). What is left then is lost; the new number is set once, however many days were missed.
- **Levelling Boron** sets `OptLacc[135]` to `2 x Atoms[4]` at once, without the other two parts. Until the next reset the number used, worked out as a day's number less what is left, can then be too high. What is left stays right.
- **Whether one can be used** also turns on the bubble's cost, the particles and the liquid. The app does not work that out yet.
