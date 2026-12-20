# Auto values Sparks and sets purple Fires where they pay

_Extends the Fire rule of ADR 0010 and ADR 0013, and the upgrade score of ADR 0013. Issue #280._

A purple (Potassium) Fire has no effect of its own. Each one adds a **Spark** a second (`Sushi[4][2]`, offline time at the AFK rate), the game never takes Sparks away, and Sparks scale every Fire: `fireEffectBase = (1 + Knowledge[9]/100) * (1 + sparkMulti/100)`, `sparkMulti = 0.2*log2(Sparks) + log10(Sparks)` percent (game code, `N.js` of 2026-12-20). So a purple Fire's worth is a permanent bonus. Auto values it like the other permanent bonuses of ADR 0013: in `ln(bucks per hour) + ln(Progress per hour)` plus the **Bonus horizon** times the Knowledge rate, with the Sparks a purple Fire makes over the **Bonus horizon** (24 h: 86,400).

- **Fire rule.** After the green set and the other columns' Fire are chosen, and only with Potassium Firelighter owned, the lit columns outside the green set go purple one at a time. The next one is the column whose Fire adds least now, on the Fires chosen so far (its sushi park in the columns left). It goes purple while the k-th purple Fire's Sparks gain (the earnings at `S + k * 86,400` Sparks against `S + (k-1) * 86,400`, on the Board with it purple) is larger than what its Fire adds. A green column never goes purple: the green set holds 99% of the bucks, and Sparks pay back through those same green Fires. A pink column is weighed by the Knowledge rate with no Lithium Fire, which Creations in a Lithium column earn `1 + fireEffectBase` times; without that rate in the model a pink column stays pink.
- **Upgrade score.** A **Sparks** term (`upgrade-terms.ts`). For a pick that changes how many purple Fires the Fire rule sets on the Save's Board (`k`; in practice Potassium Firelighter), the gain is bucks, Progress and the Knowledge rate at the Save's Sparks plus `k * 86,400`, against the Save's Sparks. It is 0 for every other pick. `k` is the Fire rule's on the Save's Board, whatever "Let Auto set Fires" is set to: the player can set the Fires the same way.
- **Not a Must-have.** Potassium Firelighter is bought on its gain per cost. A Must-have stops every other purchase while Auto saves for it, and no Script needs purple.

On the Sample Save (no Sparks, Knowledge[9] 19.5, every Fire green, fuel the Bottleneck) Potassium Firelighter scores 5.1%: one purple Fire, green's bucks multi from 2.79x to 2.94x. With no Knowledge it is green's 2.5x to 2.62x. Because of the log, each doubling of Sparks after that adds about 0.72 percentage points to the Spark multi, so the first purple Fire is worth the most and later ones about `ln(k / (k-1))` of it.

## Considered Options

- **A fixed rule (purple on every column outside the green set, or never).** Rejected. The first purple Fire is worth several percent and the fifth a fraction of that. A fixed rule would either take Charcoal away while fuel is the Bottleneck or leave Sparks unused.
- **Potassium Firelighter as a Must-have, or only as the level-0 row before No Tax on Tips.** Rejected. The first blocks every other purchase; the second gave the row a gain of 0, so it was never bought for itself.
- **Value Sparks over their whole future.** Rejected. Every other permanent bonus is counted over the Bonus horizon, so the terms stay comparable.

## Consequences

- The station model carries the Save's Sparks, and the Fire rule's model the Knowledge rate with no Lithium Fire (`fireModelFromSave`, read only when Potassium and Lithium Firelighter and Seared Knowledge are owned). Auto, the next-steps forecast and the park mode build their model with it.
- `shopMetrics` takes the Sparks to count at as a parameter (`withSparks` changes the parsed count and the raw `Sushi[4][2]`).
- Purple's on-screen hue (`fireOfHsv`, H 130-155) is still a guess. Owning Potassium puts purple in every click path from pink to orange, so a wrong band would make `setFires` warn and leave the column; it must be measured in the next live pass.
