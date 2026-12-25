# The Cog board is laid for Flags while a Cog slot is locked

_Amended by ADR 0082: 4 : 1 : 1 now holds only for the goal Flags first. Auto weighs the **Flaggy rate** by whether the next **Cog slot** opens within a year. The logarithms and the player's overrule stay._

_#470, on the findings of #465, #468 and #469 and a model run of its own. Nothing is built yet._

While any **Cog slot** is locked, **Construction Auto** lays the **Cog board** and the **Side columns** for the highest sum of the logarithms of three rates, weighted **Flaggy rate** 4, Construction EXP 1, build rate 1. With nothing left to unlock, the **Flaggy rate** weighs 0 and the other two weigh the same. There is no limit on how long the next slot may take. The **Cog board goal** lets the player overrule it.

## Why

The supervisor wants the slots unlocked, sees worth in a **Flag** on a slot that is years away, and asked whether Construction EXP should count because it raises the **Flaggy rate** later. It should, a little. Modelled on the real account with ten **Player cogs** on the board; "filled" is what each **Flag** gains, against the first row:

| Flaggy : EXP : build                     | 20th slot | Filled in 90 days | In a year | Building levels, 90 days | Best Construction level |
| ---------------------------------------- | --------- | ----------------- | --------- | ------------------------ | ----------------------- |
| 1 : 0.01 : 0.05, almost only Flags       | day 183   | 100%              | 100%      | +164                     | 4,513                   |
| 1 : 0.25 : 0.05                          | day 179   | 101%              | 104%      | +152                     | 4,725                   |
| **4 : 1 : 1**                            | day 188   | 97%               | 95%       | +174                     | 4,701                   |
| 1 : 1 : 1                                | day 233   | 79%               | 71%       | +180                     | 4,759                   |
| EXP for 90 days, then Flags              | day 215   | 32%               | 93%       | +151                     | 4,858                   |
| Build rate and EXP, one Flaggy Small cog | day 606   | 28%               | 22%       | +186                     | 4,797                   |

- **A little EXP costs the Flags nothing**: a **Player cog**'s own Flaggy rate grows with its level. More EXP than that costs more than it returns.
- **EXP first and Flags later never caught up** with the second row in five years, for any switch from 30 days to two years.
- **EXP does not give Cogs with a better Flaggy boost.** The boost of a new **Cog** is luck and does not depend on a level (game code). Collecting many Ulti Cogs does give them, and fills the Flags about five times as fast.
- **Build rate at 1** costs about 8% of a year's filling against the second row and gives 22 **Building** levels in 90 days.

## Considered

- **Flags first only while the next slot comes within 7 or 30 days**, else build rate and EXP. Recommended at first, as Flags first loses 12 **Building** levels and about 100 Construction levels in 90 days against that board. Dropped: on this account it would mean never.
- **Playing the plans forward at each plan**, as Research does (ADR 0056). Not needed: these weights stay near the fastest with today's Cogs and with those of 1,000 Ulti Cogs.
- **Weights over what the board gives today.** Rejected: repeated plans would drift.

## Consequences

- With the Cogs of 1,000 Ulti Cogs, 4 : 1 : 1 fills about 20% less than Flags alone in a year. Weighed again for #474, with 8 : 1 : 1 and 16 : 1 : 1 beside it, and kept: the weights are fixed and do not follow the Cogs owned.

  | Flaggy : EXP : build | Filled in a year, Cogs owned | With 1,000 Ulti Cogs | Building levels in that year, with 1,000 | Best Construction level, with 1,000 |
  | -------------------- | ---------------------------- | -------------------- | ---------------------------------------- | ----------------------------------- |
  | almost only Flags    | 100%                         | 100%                 | +177                                     | 4,618                               |
  | 16 : 1 : 1           | 102%                         | 98%                  | +208                                     | 4,802                               |
  | 8 : 1 : 1            | 99%                          | 90%                  | +230                                     | 4,920                               |
  | **4 : 1 : 1**        | 94%                          | 80%                  | +245                                     | 5,004                               |

  What the Flags gain at 8 or 16, the other two rates lose. The next slot comes on day 54 instead of 46 to 50. It is one line to change if the slots are to come first at any price.

- All of it is modelled from one Save, with salts free and **Buildings** finished at once. A young account was not modelled. No board was laid in the game.
