# With the Wind owned, Auto fills the Board before every Burst and Cooks below the highest affordable Tier

_Amends ADR 0010 (the Cook tier) and ADR 0013 (the Record hold, and its rejected "Cook a lower Tier")._

Once Heat of the East Wind is owned, under the **Auto** and **Combo record** Priorities:

- **Fill hold.** Every Cycle Cooks into the empty **Slots** and holds its **Bursts** while a **Slot** is empty. On the full **Board** it plays its **Bursts** (Salt right before them, as ADR 0013 says for a held Board), then parks. This replaces the **Record hold**'s forecast as the reason to hold: with the Wind, Auto always holds. Without the Wind the **Record hold** stays as ADR 0013 has it.
- **Cook tier.** `c* - k`, where `c*` is ADR 0010's Tier (the highest at or below the max Cook tier whose cost fits under the fuel cap) and `k` is the largest offset whose Cooks per hour, the fuel generation now divided by the cost of `c* - k`, stay within the **Cook rate budget** (a named parameter, 120 Cooks per hour). `k` is 0 when `c*` alone is over the budget, and the Cook tier is never below Tier 1. On the Sample Save `k` is 4 (Tier 32, about 107 Cooks an hour). Without the Wind the Cook tier is `c*`, as before. "Let the script pick the Cook tier" off still leaves the player's Tier alone.
- **Next Cycle while holding.** The earlier of fuel covering every empty Slot at the Cook tier and fuel at 90% of the cap (a named parameter), within ADR 0012's 1-60 minutes. A Cook every half minute would otherwise wake a Cycle a minute.
- The objective counts fuel at the Cook tier Auto cooks (ADR 0010's `2^c / cost(c)` with `c = c* - k`).

The numbers are in the research for [Should Auto cook lower Tiers so the Wind lifts them, or fill the Board before a Burst?](https://github.com/DarkNoriss/IdleonHelper/issues/260) (branch `research/sushi-cook-tier-wind`, `docs/research/sushi-cook-tier-wind/`): the real rules module and planner, Auto's Cycle, 6 seeds of 24 h on the Sample Save, a late account (highest Tier 63, 100 Slots) and an early one (30 Slots, max Cook tier 10, Wind just bought). Progress per unit of fuel, against today's rule:

|                                         | Sample | late | early |
| --------------------------------------- | ------ | ---- | ----- |
| today: Cook `c*`, merge as sushi arrive | 1      | 1    | 1     |
| Fill hold, Cook `c*`                    | 45x    | 41x  | 1.24x |
| Fill hold, Cook `c* - 4`                | 290x   | 177x | 3.1x  |

A full **Board** has no gaps to cut a **Wind chain**, so lifts per **Cook** go from 1.3 to 5.1 (Sample) and the chains reach the high Tiers, where nearly all **Progress** is. A lower **Cook tier** fills the **Board** for less fuel, so there are more full-**Board** **Bursts** per unit of fuel. It also pays on its own terms: a Cook `k` Tiers lower is worth `(1.83/2)^k` of a `c*` Cook per unit of fuel and needs about `0.13 k` extra Wind lifts to tie (0.51 at `k = 4`). On a held **Board** it gets 2.2 lifts below `c*` against 0.01 for a `c*` Cook. No policy wastes more than 0.1% of its fuel at the cap, so Progress per hour moves by the same ratios. Held Bursts score Combos of 22,000-33,000 against 3,000 today, so the Combo record rises as a side effect.

## Considered Options

- **Today's rule** (ADR 0010: the highest affordable Tier, merge as sushi arrive). Rejected: 45x less Progress per unit of fuel than the Fill hold alone on the Sample Save, 290x less than the Fill hold with the lower Cook tier.
- **A Cooked staircase** (each Cook one Tier under its left neighbour, down to `c* - 8` or `c* - 16`) and **mixed Tiers within one fill** (`c*, c*, c*-1, c*-2, c*-3`). Rejected: 0.6-1.8x the Fill hold at `c*`, against 1.9-6.4x for a plain `c* - 2` to `c* - 4`. The Parked layout already sorts the **Board** into descending runs every Cycle, so steering single Cooks adds nothing.
- **A lower Cook tier without the Fill hold.** Rejected: better than today (13x at `c* - 4` on the Sample), but 20x short of the same Cook tier held.
- **A fixed offset** (always 4 Tiers lower). Rejected: the depth is set by time on the Game window, and that depends on how many `c*` Cooks the fuel makes an hour. An account making 50 `c*` Cooks an hour would spend the hour cooking at `c* - 4`.
- **Deeper than the budget.** Not the default: Progress per unit of fuel kept rising with every Tier down that was tried (Sample: 3.5e5 bare Cooks per Cook's fuel at `c* - 4`, 7.4e5 at `c* - 6`), but `c* - 6` takes about 360 Cooks and 800 drags an hour, over 20 minutes of the Game window, with every other Queue item waiting. The budget is a named parameter.
- **Lift the Wind cap.** Nothing to decide: the untested cap of 25 is reached only by the Cooked staircases, and their results do not change without it.

## Consequences

- `pickCookTier` takes the Wind and the fuel generation; the Advisor's forecasts, the next-steps lines and the Cycle summary say "Fill hold: N of M Slots" and the Cook tier with its offset and Cooks per hour. ADR 0013's Record hold decision becomes the no-Wind case, and its planned-Combo-vs-record line stays as information.
- About 107 Cooks and 250 drags an hour on the Sample Save, against 10 and 20 today: 6-7 minutes of the Game window an hour, at a Cycle every 10-15 minutes as today.
- Merges wait until the Board is full, so Slot moves wait longer for empty Slots (#218 already defers them), and a new Tier or a Knowledge level comes at the next full Board rather than the next Cycle.
- Push tier is unchanged (it Bursts every Cycle): the study measured Progress, not the time to a new Tier.
- The model left out time per drag, Combo Meter pacing (the Sample has none), Copper, the Shakers, upgrades bought during a session and the Fire rule. Live acceptance checks the Fill hold and the Cook tier on the real Board.
