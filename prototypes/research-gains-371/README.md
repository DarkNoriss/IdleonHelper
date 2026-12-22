# PROTOTYPE: how far ahead the Research plan looks (#371)

Throwaway, never merged. `model.ts` is #367's, unchanged; `sim.ts` is #367's with a moving or fixed look-ahead, a least gain, and Observations found one at a time (1.3 days each for 26 to 28, 2.5 days for later ones, from the expected rolls).

`bun horizon.ts <save json> <research.json>`: the same arguments as `../research-gains-367`. One thread, idle priority, about 13 minutes. Output of the 2026-12-23 run: `results.txt`.

- 90 days, planned daily, from the 2026-12-22 Save at level 68. The decision is ADR 0056 on `docs/research-auto`.
- **Timings are rough**: another session ran builds and benches on several cores at the same time.
- New Observations are assumed to be found by daily trips. New Lenses, shapes, turning and a closed game are not modelled.
