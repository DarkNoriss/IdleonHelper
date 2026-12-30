# The Sushi Station is three Scripts: Cook, Organize and Upgrade

_#821. Supersedes ADR 0012 for the Sushi Station (one Cycle a Run, and the time of the next), the pick by forecast of ADR 0018, and what ADR 0111 and 0117 left of "stop after this Cycle". Amends ADR 0013, 0015 and 0052 (no Burst is held for a later Run, no shopping and no Shakers between Cooks), 0092 (no Sushi step) and 0118 (the station goes by the travel helper)._

_Amended by ADR 0121: with Heat of the East Wind the loop may end with pairs on a **Board** that is not full, when a **Burst** on it is worth too little. A full **Board** with a pair always **Merges**, so while fuel comes the loop still does not end by itself, but in two cases: a full **Board** with no pair left, which a small **Board** now becomes within minutes, and a game that takes no press of the Cook button for several rounds in a row._

_ADR 0120 adds a fourth **Script**, Spice, for the Shakers, and **Dashboard alerts**._

The Sushi Station had an **Auto** of its own that shopped, cooked, merged and slept until its next **Cycle**, and five one-use modes beside it. The owner wants playing by itself to be one general function, built elsewhere, as for Research (ADR 0113). A page only offers its **Scripts**, each with one role.

## The decision

The page has three **Scripts**, started by hand. None is an **Auto**:

- **Cook** (`world7.sushiStation.cook`) is a loop: cook, sort, **Merge**, and again. It never buys an **Upgrade** and never uses a Shaker.
- **Organize** (`world7.sushiStation.organize`) puts the highest **Tiers** on the best **Plates**.
- **Upgrade** (`world7.sushiStation.upgrade`) buys the best **Upgrades** until none is affordable above the reserve. It leaves the **Board** as it is.

One for the Shakers comes with #822.

All go to the World 7 town by the travel helper (ADR 0118) inside `goAway` (ADR 0111), and close the station at the end.

**A round of Cook** is what a **Cycle** of the **Auto** did, less the shop, the Shakers and the park:

1. MOVE mode off, Tier Vision on, read the **Board** and the fuel.
2. **Slot layout** and **Fires**, when "Let the script set Fires" is on. The best **Cook tier** on the fuel bar.
3. **Cook** the **Board** as full as the fuel allows. Fuel for the next **Cook** that comes within a minute is waited for, whatever the **Priority** and with the Wind or without it. Only the **Limited mode** does not wait.
4. Sort the sushi by **Tier** going down along the **Wind chain**'s path, when the Wind is owned and there is a pair to **Merge**.
5. **Merge**: with the Wind one held **Burst**, then the **Consolidation**. After it, **Cook** the freed **Slots**. Where the **Priority** allows no **Burst** (Combo record without Combo Meter), the pairs are **Merged** all the same.
6. Take the **Knowledge** levels in the BONUS tab, when some are pending.

**The loop ends** when a round made no **Cook** and no **Merge**, or when the player stops it. While fuel for a **Cook** keeps coming within a minute and a **Slot** can be freed for it, it does not end by itself, but in the **Limited mode**. It does not end with a pair on the **Board** either: a **Merge** that gains nothing now is made before the end. Two sushi of the top **Tier** are left, as their **Merge** makes nothing higher.

**Organize is called at the loop's own end**, as the same function the Script runs. **After a stop it is not.** A stop sends no more input (ADR 0111), and the exit cleanups of a cancelled **Run** get a game that can only click and read, not drag. So the **Board** stays as it is, and the log says so. A stop while Organize runs can leave the **Board** organized in part, and the log says that. The player can start Organize by hand.

**On Frozen Frames nothing more is sent**, not by a cleanup from an earlier round either: a round that ends well drops its exit cleanups, as it saw MOVE mode off.

**The sort is always descending.** ADR 0018 chose between three orders by forecast, for the most **Progress** over many **Cycles**. The owner wants the order in which the Wind can reach every sushi. By ADR 0018's own numbers, always descending is as good on the Sample Save and slightly worse on the late shape (0.96x against 1.07x). Without the Wind nothing is sorted, as the order changes nothing.

**The Merges are never put off.** The holds left a **Board** with empty **Slots** unmerged for a later **Cycle**. Now a round merges what it has.

**Cook does not buy Tier Vision.** Without it the **Board** cannot be read, so the **Run** fails and says to run Upgrade first.

## What is gone

The **Auto** and its modes (`auto`, `merge`, `wind`, `park`, `upgrade`, `last`), its step in the **Daily Auto** and its row of the **Due list**, "stop after this Cycle", the kept **Cycle summaries** with the session panel, the live **Cycle** on the page, and the switches for buying and for Shakers. The old Script id is not registered. An old **Auto** entry of it in a data folder starts nothing, and the **Daily Auto** goes on without an old Sushi step, switch or **Auto** to start.

The code for the Shakers (`shakers.ts`) stays though nothing calls it, for #822.

## Considered

- **One Script with modes.** Rejected: one id would need args to tell them apart, in the **Queue** and for whoever starts Scripts from alerts later.
- **Organize after every round.** Rejected: the next round's sort would undo it, and each costs drags.
- **Let the exit cleanups drag, to organize after a stop.** Rejected: a stop means no more input, for every Script.
- **Keep the pick by forecast.** Rejected: see above.

## Consequences

- Nothing plays the station by itself until the general function exists.
- Cook holds the **Game window** for as long as it runs. Every other **Queue item** waits until it ends or is stopped.
- A stopped Cook leaves the sushi in the order for merging, or in the middle of a **Burst**.
- The **Knowledge** rate counts from the **Cooks** the fuel allows, as there is no day of kept **Cycle summaries** to count from.

## Not verified

Nothing of this was played in the game: the loop, the way by the travel helper and the sort of a **Board** with empty **Slots** are from tests on Recordings and a simulated station.
