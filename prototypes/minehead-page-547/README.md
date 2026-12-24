# PROTOTYPE: the Minehead page and its dashboard tile (#547)

Throwaway, never merged. Question: what do the Minehead page and the dashboard show?

`bun install --frozen-lockfile`, then `bun run prototype:minehead` serves http://localhost:5199. The bar at the bottom changes the layout (also with the arrow keys) and the situation. Buttons only say what they would run.

- **A**: one row per job, as on the Research page. **B**: the fight, the Opponent first. **C**: the ladder of all Opponents. **dashboard**: the daily tile, and as an option what the plan is short of.
- The page is in `src/mainview/app/pages/world-7/minehead/prototype-*`. Pictures are in `pictures/`.
- **Real**: levels, currency and Opponent of the Local save of 2026-12-24 06:38, the buys and the four games of #539, base damage, HP, Depth Charges, 11,541 currency an hour with the game open.
- **Modelled** with the tools of #541 and #544 (`model/`, `gen.ts`): every chance, Strength, the buys to come, the Doubler ranking, the table for playing by hand. The pace of 3,119 an hour is 11,541 / 3.7 (#541).
- **Made up**: the unfinished game, the two failures, "not open yet", the other tiles of the dashboard. The Turns of past games are simulated.
- `hand.ts`: the table for playing by hand won 476 of 3,200 simulated games, a choice by simulated games each Turn 480 of the same.
- The chance to win needs the Play rule that is best against that Opponent. With the one Strength is measured with, the 13th came out at 89% instead of 95%.
- `one-file.ts` makes the single HTML file.
