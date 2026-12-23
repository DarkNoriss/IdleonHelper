# PROTOTYPE: the Construction page (#478)

Throwaway, never merged. Question: what does the Construction page show, and how does the player run the modes from it?

`bun install --frozen-lockfile`, then `bun run prototype:construction` serves http://localhost:5198. The bar at the bottom changes the variant (also with the arrow keys) and the situation. Buttons only say what they would run.

- **A**: the desk, the board is the page. **B**: one row per job, as on the Research page. **C**: the run sheet, done / now / later.
- The page is in `src/mainview/app/pages/world-3/construction/prototype-*`. Pictures are in `pictures/`.
- **Real**, from the Save of 2026-12-23: the board, Side columns, rates, Flags, Buildings, salts, Cogs waiting, Surplus Cogs. The plan is searched with the model of #468 and #474.
- **Made up**: the past Cycles, clock times and time to the reset, the levels and times after a Cycle, the failure, and the whole young account. Trimmed slots (6) are from #466.
- **Not wired**: changing the Cog board goal does not plan again; a switched-off job does not change the plan.
- `gen.ts` made `prototype-data.json` from a Save in the game's shape (not committed). Characters are numbered, no name is in it. `one-file.ts` makes the single HTML file.
- `gen.ts` found that the pruning of #474 (`drag.ts`) can take Excogia squares apart. It keeps them whole; the gain is the same, for 0 to 8 more drags.
