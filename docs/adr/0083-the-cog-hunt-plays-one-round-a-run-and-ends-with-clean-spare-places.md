# The Cog hunt plays one round per Run and ends with clean Spare places

_#668, a part of #506. Built, not seen live. Its switch is on by default (the owner, 2026-12-26). Amends ADR 0062, which has **Construction Auto** fill the free **Spare places** on each visit. Uses the proofs of ADR 0065, 0081 and 0084 as they are._

ADR 0062 looks for good Ulti Cogs with about 50 of them a visit, so 1,000 take weeks. The **Cog hunt**, the `hunt` mode of the Construction **Script**, does it in one go: it collects, trashes the **Surplus Cogs** and lays the **Cog board** in rounds until more rounds bring nothing. Then it leaves the **Spare places** free, so that the next day's **Small cogs** and **Jewel Cogs** find room.

## A round is one Run, cut at the Save

What a new **Cog** gives shows only in a **Save**, and a Cog may be trashed only by a Save written after the last change (ADR 0062, 0065). So the wait for the Save lies between two **Runs**, and other Scripts may play in it (ADR 0012). Without a newer Save a Run sends no input and comes back in a minute.

Each round, with Construction opened once: trash, then lay the board if the plan gains at least 1% of the goal, then collect down to the places kept free. Trash comes first because after a laying only a newer Save may be trashed by.

## When it ends

Decided at the start of a Run, by the new Save and its plan. The first that holds: 5 rounds in a row whose new Cogs gained nothing; 60 minutes since its first input; fewer than 10 places above those kept free; the round before collected nothing. Then a **closing Run** trashes and lays but collects nothing, and if it laid the board, one more trashes what came off it.

"Clean up the board" means the **Spare places** only. The Cog board is never trashed (the owner, 2026-12-25).

**Any doubt ends it at once**, and it does not come back by itself: a Cog that does not show what the Save says, totals that are off, a drag whose end cannot be told, trash that does not read off, a job that failed, no plan. It trashes hundreds of Cogs for good with nobody watching. **Frozen Frames** and a **Game restart** are no doubt: it starts over with its counts kept.

If no newer Save comes within 10 minutes of the last closing step, it ends and says that the places were not cleaned.

## What it may trash

Less than Construction Auto: no **Small cog**, and only when **the list is the same by the plan of every Cog board goal**. The rule for Surplus does not ask the goal, but the Cogs a plan uses are taken off the list. If the lists differ, nothing is trashed and the hunt ends. All goals are planned only when there is something to trash, in the planning worker (ADR 0014).

## Construction Auto beside it

- **While a hunt is on**, Construction Auto does only **Buildings** and **Flags**. Otherwise it would move Cogs between two rounds, and the hunt's Save would be too old each time. The hunt takes the day's **Jewel Cogs** itself, first in each round.
- **While no hunt is on**, it fills the free **Spare places** with Ulti Cogs by itself, as ADR 0062 has it, also with the hunt switched on. The owner, 2026-12-26: "Keep filling". So its next **Construction Cycle** can fill places that a hunt has just emptied.

**This changes when the Daily plan plays the hunt.** The hunt then brings the Ulti Cogs, and Construction Auto collects Jewel Cogs only whenever the hunt is switched on, so that the places stay free for the next day. In the code that is one line, in `src/shared/construction/settings.ts`: `DAILY_PLAN_PLAYS_HUNT` becomes true. `isJewelCogsOnly` reads it for Construction Auto, the Construction page and the Due list alike. The tests of "Keep filling" fail then, and change with it.

A hunt is on for as long as its item is in the **Queue**: for Construction Auto, for the **Construction page** and for the **Due list**. So one that ended, or that the player took out between two Runs, is over at once, and one that starts over after **Frozen Frames** or a pause is still on.

**Only one Run moves Cogs at a time**: no two of a hunt Run, a Cog job of Construction Auto (trash, board or collecting) and a one-use Run of the same three can trash, lay or collect at once. Runs of the Queue never overlap, but one started ad hoc by the dev command can go on beside them. So each takes a mark in memory before it moves a Cog, and gives it back however it ends. Who finds it taken sends no input for that:

- **Construction Auto** leaves out the job. It asks right before each of the three, as another Run can begin after its own.
- **A one-use Run** fails and says why. It holds the mark for its whole time, the wait for a Save included.
- **A hunt** comes back a minute later. That counts as no round, and a hunt that is closing still cleans up after it. The end after 60 minutes holds, with the 10 minutes for closing after that. An ad-hoc hunt has nothing to come back to, so it fails and may be tried again.

A Run of Construction Auto beside a hunt says that its work is about Buildings and Flags only, or the Due list would take the trash, the board and the collecting for done.

## What a Run tells

As `WorkEnd` (ADR 0093): **more today** with the time to come back; **done**, or nothing due when no round did anything; **failed** and not to be tried again that day, for a doubt or places not cleaned. Without a time to come back the Queue item ends. Which **Game day** is done is the **Daily Auto**'s to keep (ADR 0091).

## The switch and the button

The switch says whether it may play by itself, and it is **on by default**. The button on the **Construction page** starts a hunt at once, with no question before it, and with the switch off too. The owner, 2026-12-26, asked whether the button should ask first:

> dont additional ask, just switch with on by default also, if we are trashing surplus cogs, that means those cogs are not usefull, we already tried optomize boar with them so they are just bad left

This replaces the earlier rule of this ADR, by which the switch stayed off until one watched hunt went well and the owner said yes. Nothing else is loosened: trash reads off first in every mode (ADR 0084), what may be trashed is bound as above, only one Run moves Cogs at a time, and any doubt ends the hunt.

What the default does by itself, with no button pressed:

- **It starts no hunt.** Nothing puts one in the **Queue** but the button: the **Daily Auto** does not play it yet (ADR 0094).
- **It adds no trashing.** Construction Auto trashes as ADR 0062 has it, once the player has started it, or has turned on the Daily Auto and its Construction step, both off at first. One that was on when the app closed comes back at the next app start with no press (ADR 0091) and trashes again; that was so before the hunt. A hunt does not come back.
- **It changes nothing in Construction Auto**, until the switch-over above.

A switch that the player turned off stays off. Settings kept by a version without the switch get it on.

## Considered Options

- **One Run for the whole hunt.** Rejected: it holds the Queue while it waits for Saves.
- **A part of Construction Auto.** Rejected: that one comes at most once an hour and for other reasons.
- **Trash what is on all the lists when they differ.** As safe for the Cogs, but not what the owner approved. To ask again if the live check shows that they differ often.
- **Lay first, then trash.** Rejected: one more wait for a Save in every round.

## Consequences

- At some 40 Cogs a round the question after 1,000 Ulti Cogs (ADR 0062) comes after a few days (estimate).
- A **Hunt round** is kept beside the Construction Cycles and marked. Its Cogs count towards the gain; it is not counted as a Cycle.
- The counts live in memory: after a restart of the app a hunt counts from the start.
- Four plans take about 30 s (estimate, from the times in PR #613), while the game is left alone.
