# Auto keeps the Plates in bands

_Extends the Slot layout of #218 (`planSlotLayout`). Issue #311._

#218 made the owned Slots one row-major block and moved only as many Hot Plates as fit into the Hot (green) columns. Every other Plate stayed where it was bought, so the Board looked random. A Plate's position earns in only two ways: a Hot Plate under a green Fire, and the sushi the Parked layout gives it. A Cold or Milktoast Plate's daily Knowledge EXP is also multiplied by a Lithium Fire in its column, but that is a few EXP a day against about 100 EXP for each Creation. So every layout with the same number of Hot Plates in the Hot columns earns the same.

With Movement Mittens, Auto therefore keeps the **Plate bands**. The owned Slots are taken column by column: the Hot columns first, then the other lit columns, then the unlit ones, each left to right and each top to bottom. They get the Hot Plates first, then Cold, then Milktoast, then regular. Plates already of their band's type never move. When empty Slots run short, contiguity comes first, then Hot into the Hot columns, then the rest of the bands, and every Slot move puts at least one Plate right. A deferred plan therefore only gets closer.

When Auto sets the Fires, the Hot columns are the leftmost `k` lit columns, so the band order is the lit columns left to right whatever `k` is. The bands put as many Hot Plates in the green columns as fit for every `k` at once. A change of Fires (Bottleneck flips, pink, purple, how many columns are green) moves no Plate. Only a new Slot or a newly lit column does, and then by a few Slot moves at the band edges.

## Considered Options

- **Keep #218 (move only Hot Plates).** It earns the same, but it looks random, and that is what was asked to change.
- **Bands that follow the Fires of each Cycle (Knowledge Plates under pink, Hot Plates under whatever is green now).** Rejected. The Fire outside the green set flips between orange and pink with the Bottleneck, and purple comes and goes (ADR 0022). Plates would be reshuffled Cycle after Cycle for a Lithium gain of a few EXP a day.
- **Row bands (Hot along the top rows).** Rejected. The green Fires are columns, so Hot Plates in rows would leave most of them off green and lose bucks.
