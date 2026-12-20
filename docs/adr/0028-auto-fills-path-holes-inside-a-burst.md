# Auto fills Path holes inside a Burst, from Slots no Wind chain passes through

_Extends #304's fill; #308._

Every **Merge** empties its source **Slot**. On a **Board** arranged descending along the **Wind chain**'s path, the source of an adjacent pair always sits in the path of the chains onto **Slots** left of it, so a **Burst** keeps making **Path holes** of its own. #304 filled only a **Path hole** that was already empty when a plan started; live pass 5 of #244 saw a plan Merge a **Slot** away and four of its own chains stop there (Cycle 8), and a hole from plan 1 stop five chains of plans 2 and 3 for good (Cycle 1).

The planner now treats a **Path hole** the same whatever made it:

- **Which hole.** The first **Path hole** a planned chain stops at that has a donor: empty on the plan's starting **Board**, or emptied by an earlier step of the same plan.
- **Where the fill goes.** Right after the step that emptied the hole (first, for one that was already empty), then the rest of the plan is searched again from there. The fill is kept only when the plan with it beats as many **Merges**, **Moves** and **Swaps** of the plan without it, so a fill that costs more Combo window than its lifts are worth is dropped.
- **Where the sushi comes from.** A **Slot** no **Wind chain** passes through: a sushi no chain can lift (the **Slot** before it is locked, or holds a sushi not higher), or the last sushi before an empty **Slot**. Never a neighbour of the hole (that only moves the hole along the path) and never a **Slot** the plan drags or lifts. The **Tier** that fits best: below the **Tier** the chain compares at the hole, the lowest above the sushi after the hole, else the highest at or below it; a sushi no chain can lift before a last sushi.
- **One extra search per plan.** The plan's time comes out of the **Combo** window, so the planner tries one fill, not every hole and donor.

Which partner a **Merge** uses as its source is left to the beam search; the fill repairs what that leaves.

Every step of a **Burst** plan, **Moves** and **Swaps** included, is in the log with its **Slots**, and a fill says which **Path hole** it fills, so a soak can tell a fill that was never found from one the plan dropped.

## Considered Options

- **Steer Merge sources out of the path** (a term in the objective for holes a plan leaves). Rejected for now: on a descending **Board** both sushi of an adjacent pair are in the path, and the right source is the one that keeps its own chain; a worth for holes left to later plans is a new tunable the fill makes unnecessary.
- **Try every hole and donor.** Rejected: each try is a full search (up to about 1 s on a full **Board**) inside the **Combo** window.
