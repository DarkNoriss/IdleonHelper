# The Daily Auto may spend nothing of its own, and the hunt is Construction's work

_#621 and #623 of map #615. Held to by the Daily Auto (#675): it starts an Auto only with the settings that the window told in this app start, never with older ones kept on disk and never with defaults; until then the step waits, and no Auto is held. A visit for short entries (#676) starts no Auto at all. The hunt is built (#668), and the Daily Auto does not play it yet; a visit never goes between two of its rounds. Builds on ADR 0062, 0084, 0092 and 0093. The hunt itself is #668, with its own ADR._

**Turning the Daily Auto on allows nothing new.** Each **Due entry** spends what its own Auto may, by that Auto's own switches and limits. The dashboard shows in one place what each may spend, read from the table of ADR 0092.

These always ask the owner first, whatever the switches say:

- gems, and anything bought with real money;
- placing a **Doubler** of any kind (**Minehead Doublers** too);
- trashing any **Cog** that is not a **Surplus Cog**;
- anything that cannot be undone and that no ADR allows.

An entry that needs one of them does not play it; it says that it waits for the player.

## The hunt

**The Construction work builds it (#668), one Run per round.** The Daily Auto only depends on it, and is built and tested without it: until it plays the hunt, the first **Daily step** is a normal **Construction Cycle**. While a hunt that the player started is in the **Queue**, that step waits for it. The hunt has a switch of its own, on by default (ADR 0083).

What the Daily Auto needs is how each Run of it ended, as plain data:

| The hunt says    | The step                                                                   |
| ---------------- | -------------------------------------------------------------------------- |
| more today       | goes on, at the time that the Run asked for                                |
| done today       | done, or nothing due when no round did anything                            |
| ended by a doubt | failed, with the reason, and not tried again that day: it trashes for good |

## When trash is on

The owner's words, whole:

> auto is propably gonna do the loop, so it means, we should always turn off it when rearanging board or collecting cogs, but at the end (board otpimized, no more work to do) we shoulkd turn trash and clean up the board so next day can give us tiny cog and we can start with fresh board on next day to collect jewel cogs, (the hunt cogs loop also will trash cogs on the loop)

How they are read here. **It is a reading, not the owner's words:** trash is off while the board is rearranged or Cogs are collected; the hunt trashes Cogs as a part of each round; when the day's Construction work is over (board optimized, nothing left to do), trash is turned on and the board is cleaned up, so that the next day starts with a fresh board for **Jewel Cogs**.

#668 holds the detail and reads "clean up the board" as the **Spare places**, not the **Cog board**. Its session puts that to the owner. No step but Construction's touches the trash switch, so nothing here hangs on the answer.

ADR 0084 (PR 628, merged on 2026-12-25) already has trash read off before anything else is done in Construction. The stop on all Construction trashing that waited for it has ended.

## Considered Options

- **A list of allowances of the Daily Auto's own**, above the Autos'. Rejected: two lists can disagree.
- **Ask each day before anything that cannot be undone.** Rejected: at 03:10 nobody answers.
- **The hunt as a part of the Daily Auto.** Rejected: it mixes Construction's rules with the order of the day.
- **One hunt Run of up to 60 minutes that waits for each Save.** Rejected: nothing else plays for that time, against ADR 0012, and a freeze costs all of it.
