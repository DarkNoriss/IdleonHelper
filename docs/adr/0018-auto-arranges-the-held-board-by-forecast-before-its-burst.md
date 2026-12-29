# Auto arranges the held full Board by forecast before its Burst

_The pick by forecast is superseded by ADR 0119: the Board is always sorted descending. How the Swaps are made stands._

_Amends ADR 0015 (the Fill hold's Burst). ADR 0010's Parked layout is unchanged: it is still where the sushi sit between Bursts._

Under a **Fill hold**, once the **Board** is full and right before its first **Burst** (after Salt, when Salt is used), **Auto** chooses an **Arrangement** by forecast:

- **Candidates.** The **Board** as it is; **descending**, every sushi sorted by **Tier** along the **Wind chain**'s path (owned **Slots** row-major, so the chain wraps from column 14 into the next row's column 0); and **sawtooth**, strictly descending runs that each take one sushi of every **Tier** left, highest run first.
- **Pick.** Each candidate's whole **Burst** is forecast with `planBurst` and the objective the **Burst** will be played with (Priority Auto's, or Combo score first for a record **Burst**, ADR 0015's amendment). The best forecast wins, and ties go to the fewest drags, so "as it is" wins a tie.
- **Drags.** The **Arrangement** is reached with Swaps only, through the park sort (`planPark` with the candidate's order), so it never **Merges**. It is checked predict-and-verify like a park (ADR 0009). The **Burst** follows at once, and the park after it puts the **Parked layout** back.
- Only the first **Burst** on the full **Board** is arranged. The **Bursts** after it in the same Cycle play on what that **Burst** left.

The numbers are in the research for [Should Auto arrange the held full Board along the Wind's path before its Burst?](https://github.com/DarkNoriss/IdleonHelper/issues/271) (branch `research/sushi-arrange-burst-271`, `docs/research/sushi-arrange-burst-271/`). It used the #260 simulator, ADR 0015's Fill hold at `c* - 4`, 6 seeds of 24 h. Progress per unit of fuel, against no arranging:

|                    | Sample | late  | early |
| ------------------ | ------ | ----- | ----- |
| descending, always | 1.57x  | 0.96x | 1.04x |
| sawtooth, always   | 0.77x  | 0.48x | 7.1x  |
| **by forecast**    | 1.57x  | 1.07x | 1.04x |

The **Parked layout** puts the highest sushi on the green columns' Hot **Plates**, row by row. So each row starts high and ends low, and a chain reaching column 14 stops at the next row's column 0 (live pass 3 of #244: 4.1 lifts per **Merge**, longest chain 8). Where the high sushi are many distinct **Tiers**, as on the Sample Save, descending makes them one long run. Where they sit at the **Tier** limit (the late shape) it gains nothing, and sawtooth halves Progress there. Arranging by forecast never lost on any shape. It costs 4-8 Swaps a **Burst** and three **Burst** forecasts of about 1 s each in the planning worker (ADR 0014).

## Considered Options

- **No arranging** (ADR 0015 as built). Rejected: 1.57x less Progress per unit of fuel on the Sample Save, the account this app is tested on.
- **Always descending.** Rejected: as good as the forecast on the Sample Save but slightly worse on the late shape (0.96x), and 2-4x the Swaps.
- **Always sawtooth.** Rejected: 7.1x on the early shape but 0.48-0.77x on the big **Boards**.
- **Park in descending order and drop the bucks layout.** Not studied as a rule: a held **Board** waits hours between **Bursts**, and the Hot **Plates** and green Fires pay for every one of those hours. Arranging for the length of one **Burst** keeps them.
- **Leave arranging to the planner's Moves.** The planner already plans Moves and Swaps within 3 **Slots** inside a **Burst**. They cost **Combo** window time and cannot reach a wrap 15 **Slots** away. An **Arrangement** costs no window time, because it comes before the **Burst**.

## Consequences

- The Fill hold's Cycle gains a step between "the **Board** is full" (and Salt) and the **Burst**, with one log line naming the **Arrangement** picked, its forecast against "as it is", and its Swaps. The Advisor's next steps and the Cycle summary name it too. The Record hold without the Wind is unchanged: without the Wind, order on the **Board** changes nothing.
- About 4-8 more drags a held **Burst** on the Game window, and 2-3 s more planning per held Cycle in the worker.
- **Known gap.** On the early shape, sawtooth wins 7.1x over 24 h, but the one-**Burst** forecast ranks "as it is" first. The gain builds up over many **Bursts**: the highest **Tier** climbs, which raises the **Tier** limit. A forecast over more than one **Burst** may see it. That is left to its own research.
- Live pass 4 of #244 checks one arranged **Burst** on the real **Board**: lifts per **Merge** against the forecast.
