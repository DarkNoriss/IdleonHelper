# PROTOTYPE: the Research page (#373)

Throwaway, never merged. Question: what does the Research page show, and how does the player run the modes from it?

`bun install --frozen-lockfile`, then `bun run prototype:research` opens http://localhost:5199. In the dev app it is also `world-7 / research (prototype)`. The bar at the bottom changes the variant (also with the arrow keys) and the situation. Buttons only say what they would run.

- **A**: numbered steps, like the Sushi Station Advisor. **B**: the two boards are the page. **C**: one row per job.
- The page is in `src/mainview/app/pages/world-7/research/prototype-*`. Pictures are in `pictures/`.
- **Real**: the layout, Insight, squares, points, the plans and the EXP curve, from the 2026-12-22 Save and the model of #367/#371. Rolls (8) are #394's.
- **Made up**: times of day, "2m ago", the notes in "needs the player", rolls and points on day 3.
- `gen.ts`, then `shape-fix.ts`, made `prototype-data.json` (same arguments; see the top of each). `model.ts` and `sim.ts` are #371's.
- 30 daily plans, the shape search and one more plan took 7 minutes elapsed at idle priority on a busy PC. Not a benchmark.
