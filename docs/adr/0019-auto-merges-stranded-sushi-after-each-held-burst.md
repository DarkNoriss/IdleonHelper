# Auto Merges the Stranded sushi after each held Burst

_Amends ADR 0015 (the Fill hold's Cycle) and closes the known gap of ADR 0018 (the early sawtooth gain)._

Under a **Fill hold** (Heat of the East Wind owned), right after the Cycle's last held **Burst** and before it parks, **Auto** makes a **Consolidation**:

- **What.** Every pair of **Stranded sushi**: sushi above the **Tier limit** (highest **Tier** ever minus 6) and below the Top Tier. The lowest such **Tier** with two sushi goes first, its two leftmost sushi Merge, and the search starts again, because a **Merge** that makes a new highest **Tier** raises the **Tier limit** and changes what is Stranded. It ends when no **Tier** above the limit has two sushi. A Top Tier (64) pair is never Merged (#223); a Tier 63 pair is. **Unreadable Slots** are left alone.
- **How.** Plain **Merges** through the rules module, carried out predict-and-verify like any **Merge** (ADR 0009). None starts a **Wind chain**, so there is no chain wait. The park follows as before.
- **Why the objective does not find it.** A **Merge** keeps Progress (`2^(t+1) = 2 * 2^t`), so a **Merge** of **Stranded sushi** gains nothing the planner can see. A freed **Slot** counts only up to the **Cooks** the fuel on hand buys, which is about none at a held **Burst**, and the **Tier limit** is not in the objective. So the **Stranded sushi** stay, they pile up at the limit plus one, and on a small **Board** they take most **Slots**.

The numbers are in the research for [Why does a sawtooth Arrangement win on a small early Board, and how can Auto see it?](https://github.com/DarkNoriss/IdleonHelper/issues/274) (branch `research/sushi-sawtooth-early-274`, `docs/research/sushi-sawtooth-early-274/`). It used the #271 simulator, the Fill hold at `c* - 4`, 6 seeds of 24 h. Progress per unit of fuel, against the Fill hold with no arranging:

|                                 | Sample | late  | early |
| ------------------------------- | ------ | ----- | ----- |
| by forecast (ADR 0018)          | 1.59x  | 1.09x | 1.04x |
| sawtooth, always                | 0.77x  | 0.47x | 7.1x  |
| Consolidation                   | 1.50x  | 1.20x | 13.9x |
| **by forecast + Consolidation** | 3.35x  | 2.12x | 20.8x |

On the early shape (30 **Slots**) 20 of 30 **Slots** hold **Stranded sushi** after 2 h without it, and each **Burst** makes 3.8 **Merges**. Sawtooth won there only because it interleaved the **Stranded sushi** with low ones, where the planner Merged them to open chains. Across 12 early shapes (15-100 **Slots**, highest **Tier** 4-16 above `c*`) a **Consolidation** never lost (1.00x-35x). The gain is largest where the highest **Tier** is close to the **Cook tier**. A **Consolidation** is 1-3 **Merges** a Cycle on the 100-**Slot** shapes. Each one also raises bucks (`2.31^t` per sushi from Tier 16, so +15% a **Merge**) and is a **Creation** (Knowledge EXP).

## Considered Options

- **A forecast over two or more Bursts** (the question's idea). Rejected: over two **Bursts** it still picked "as it is" 95% of the time and got 1.60x against sawtooth's 4.35x (early shape, 12 h). The pile-up builds over hours of **Bursts**.
- **Always sawtooth.** Rejected, as in ADR 0018: it loses from 60 **Slots** up (0.47-0.93x).
- **Value a freed Slot as a Cook whatever the fuel.** Rejected: 8.2x on the early shape against 13.9x. It Merges every pair, the cheap ones too, and does not aim at the limit.
- **Play the held Burst for Push tier.** Rejected: 1.04x. A **Stranded** pair below the highest **Tier** does not change the highest **Tier**.
- **Put the Tier limit and freed Slots into the objective.** Not built: it needs a worth for a higher limit over the coming hours, which is what the multi-**Burst** forecast failed to see. The rule gets the gain with no new tunable.

## Consequences

- The Fill hold's Cycle gains a step between its last **Burst** and the park, with one log line: the **Merges** made, the **Slots** freed and the **Tier limit** before and after. The Advisor's next steps and the Cycle summary name it.
- ADR 0018's Arrangement stays and picks descending or sawtooth more often once the **Stranded sushi** are gone (Sample: as it is 14, descending 87, sawtooth 91 picks, against 168/77/9 without it).
- Not modelled: whether its **Merges** fall inside the **Burst**'s **Combo** window. When they do, they add their **Tiers** to the **Combo**.
- Live pass 4 of #244 checks one **Consolidation** on the real **Board**: no chain starts, the **Slots** free up, and the **Tier limit** in the next **Burst**.
