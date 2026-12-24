# PROTOTYPE: what better play and buying gain in Minehead (#541)

Throwaway, never merged. Our own code from the rules in #538; write-up in `docs/research/minehead-gains.md`.

- `game.ts`: a game by its rules, and ways of playing it. `account.ts`: costs, HP, damage, income.
- `plan.ts`: what a level adds, and ways of spending.
- `now.ts` (chances today), `exact.ts` (best play by calculation), `value.ts` (each upgrade), `respec.ts` (the levels already bought), `days.ts` (90 days), `sens.ts` (wrong inputs), `order.ts` (plain or Golden Tiles first).

Each takes a JSON file with the account, described in `account.ts`. It is made from a Local save and never committed. Run with `bun` at low priority.

Added for #544 (results in ADR 0074): `live.ts` (a rule of play chosen anew each Turn, and a table from sampled Turns), `cmp.ts` (`bun cmp.ts <now|after|rich> <hp> <fixed|one|two|table> <games> <seed> <scale>`), `warm.ts` (a short search while buying), `hpfind.ts`. They need no account file: `levels.json` holds the upgrade levels of the committed Sample Save.
