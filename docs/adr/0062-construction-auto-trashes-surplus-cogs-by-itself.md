# Construction Auto trashes Surplus Cogs by itself, and hunts for good Ulti Cogs

_#472, on the findings of #465 and #468. The `trash` mode is built (#520); nothing was trashed in the game by it yet. Amended by ADR 0083: while a **Cog hunt** is on Construction Auto leaves the Cogs to it, and once the Daily plan plays the hunt it fills no free **Spare place** with Ulti Cogs while the hunt is switched on. Until then it goes on filling them._

**Construction Auto** trashes **Surplus Cogs** with nobody watching, although a trashed **Cog** cannot be had back. It also fills the free **Spare places** with Ulti Cogs on each visit, down to the ones it keeps free, and a later visit trashes those that turned out to be **Surplus Cogs**. Trashing is on by default; a switch turns it off.

## Why

- **Room.** The real account has 16 free **Spare places**, and 5 **Jewel Cogs** and 2 **Small cogs** come each day. Without trashing the places are full in about two days, and then the daily ones are lost.
- **The hunt.** The boost of a new **Cog** is luck, and Ulti Cogs are practically free there. No owned **Cog** boosts the **Flaggy rate**. The best of 1,000 Ulti Cogs would give about x6.8 **Flaggy rate**, x1.32 build rate and x1.04 Construction EXP, each with the board laid for that rate alone (simulated). Nothing else found raises the **Flaggy rate** several times over. At about 50 a visit that is some 20 visits (estimate).

## The rule

- A spare **Cog** may go only when 96 others that stay are at least as good in everything it gives: the board has 96 places. A **Cog** with a boost is compared only with **Cogs** of the same shape. What a **Cog** adds by itself is left out only where it is too small to matter on that account.
- The best 24 **Small cogs** of each kind stay. Player, Yin and Yang Cogs cannot be trashed.
- Only a **Cog** that a **Save** written after the last change shows in its place. The trash switch must be seen on before and seen off after. In any doubt nothing is trashed in that Run.

On a Save of 2026-12-23 this lets 41 of the 73 spare Cogs that are not **Small cogs** go, none with a boost.

## Considered

- **Never trash.** The places fill up and the daily Cogs are lost.
- **Only on the player's click.** Safest, but then Construction Auto needs the player every few days.
- **By itself, for room only.** Keeps it running alone, but gives up the hunt.
- **Trash every spare Cog**, as the present script does. Dropped: it also trashes what could still be used.

## Consequences

- A **Cog** that a later game version makes useful may be gone by then.
- Under this rule nearly every **Cog** with a boost stays, so those would fill the places in time. ADR 0063 adds the stricter rule for them.
- The weights of ADR 0061 were weighed again for such Cogs and kept. Auto has other weights since ADR 0082, for which they were not weighed again.
