# PROTOTYPE: the Alchemy page (#648)

Throwaway, never merged. Question: what does the Alchemy page show?

`bun install --frozen-lockfile`, then `bun run prototype:alchemy` serves http://localhost:5201. The bar at the bottom changes the layout (also with the arrow keys) and the situation. Buttons only say what they would run.

- **A**: one row per job, as on the Research page. **B**: the Bubble order is the page, the other jobs a narrow list beside it. **C**: the four cauldrons as a map, coloured by how far each bubble is.
- The page is in `src/mainview/app/pages/world-2/alchemy/prototype-*`. Pictures are in `pictures/`.
- **All accounts here are made up**, the past Alchemy Cycles too. `LATE=<json> bun run prototype:alchemy` shows a real account in place of the late one. That file is the account's: never commit it.
- `prototype-model.ts` works out every line from the account by the rules of #638 to #645, so goals, skips, the Prisma order and the settings plan anew at once. Bubbles, prices and sigils are the game's own numbers (#633, #634).
- **Not wired**: the switches do not change the plan; the amount to keep and the skip of a vial do nothing. Discounts are one factor for each cauldron, and a sigil that rises does not change the rest of the day.
- `one-file.ts` makes the single HTML file.
