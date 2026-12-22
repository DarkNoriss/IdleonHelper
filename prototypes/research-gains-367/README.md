# PROTOTYPE: what better Research layouts gain (#367)

Throwaway, never merged. Our own code from the formulas in #363; write-up in `docs/research/research-gains.md`.

- `model.ts`: the formulas, calibrated on #365's screen values, and exact searches for Lenses and Grid shapes.
- `now.ts`: checks the model against #365's screen values, then the best layouts today.
- `sim.ts`: plays the account forward with different rules for moving Lenses.
- `more.ts <save> <research.json> <toolbox checkout> today|month`: missing Observations, level 70, grid order, the month. Its `toolbox` mode was never run.

Arguments: a JSON file with `R` (the Save's `Research`), `lv`, `exp`, `req` of the active character, and IdleonToolbox's `data/website-data/research.json`. Runs at idle priority on one thread.
