# Input to the game can be lost

For whoever writes a **Script** or sends a **Probe** that clicks or drags. The decision behind it is [ADR 0070](adr/0070-a-lost-drag-is-read-back-and-sent-again.md), the measurements are in [the drag timing write-up](research/drag-timing-292/README.md) (#292).

## The rule

**Never assume that input landed. Read the result, and redo what did not land.** `game.drag` and `game.click` return when the input is sent. They do not know whether the game took it.

1. **Read back** something that only the input can have changed: the Slot is empty, the panel is open, the number is the predicted one.
2. **Give it time.** The game can show a change late. Poll until it shows or a time is over; one look right after the input is not enough. With many drags sent and the last one not seen, those before it may be on their way too: plan nothing new until the screen has settled (`readSettled` in `world7/sushi-station/settled-read.ts`).
3. **Redo only when the read shows that nothing changed.** Sending again blindly can undo the first one: a second click turns AUTO back, a second Swap swaps back.
4. **If something else changed, plan again** from what the read shows. Do not repeat the old input. A new drag from where the thing now lies is no repeat: the `lenses` job drops a Lens that lost its drop again (ADR 0112).
5. **Set a limit** on the redos, then stop and say so in the log. A game that takes no input at all may be frozen (below).

**Do not send drags back to back with a short gap.** A release and the next press then fall into one game frame, and both drags are lost: at about 31 ms live 17 to 21 % were. A read between two drags prevents that, and is the default. Many drags whose results can be checked together may go as one batch with a gap of 60 ms, one read, and a repair: a sort does ([ADR 0124](adr/0124-the-sort-sends-a-batch-and-repairs-it.md)). It is only safe where a lost drag cannot turn a later one into something else; a sort guards against a Merge.

## Why input is lost

- **The game reads the mouse once per drawn frame** (game code). A mouse event only sets a flag and a position. The next frame handles the press first, then the release.
- **Its main thread stalls.** In a long stall no frame is drawn, and what arrives meanwhile falls together. The longest unbroken busy stretch measured was about 1 s.

| Inside one stall             | What the game does                                                 | Lost             |
| ---------------------------- | ------------------------------------------------------------------ | ---------------- |
| a press and its release      | picks the thing up at the end point and drops it there             | 1 drag           |
| a release and the next press | the new press replaces what was held, which goes back to its place | 2 drags in a row |

A release and a later press **elsewhere** in one stall is worse on the Research screen: the game drops a Lens by where the mouse is when it gets to the release, so it lands nowhere (#757, ADR 0112). Leave the mouse where it dropped for a while before the next click.

Losses come in bursts, up to 7 drags in a row. In all the measured batches of Swaps no sushi landed on a wrong Slot. The Research Scripts also check for a drag that lost only its end, which leaves the thing off its place and not at its target.

On a loaded PC far more is lost. Measured live on 2026-12-30, in one recorded Run of the Sushi Cook Script while another project's test runs used the CPU: 26 of 83 Board drags were lost (31 %): 20 of 63 first sends and 6 of 20 immediate resends. Every lost drag but the last landed later with the same coordinates, so no Slot and no plan was at fault. `guess`: the other test runs were what slowed the game; they also overlapped one clean Run.

So the limit on redos must sit above a burst. `DROPPED_DRAGS_LIMIT` in `world7/sushi-station/carry-out.ts` was 3, and each step is sent twice, so two lost steps in a row ended a Run: both live Cook Runs of that day ended so. Calculated, not measured: at an independent 31 % loss a limit of 3 ends 43 % of Runs of 60 steps and 75 % of Runs of 150. It is 10 now, about five steps in a row, or three of a sort's repair (4 sends each; with its batch, which counts as one, it stops at a count of 13; the log says how many were really sent). `guess`, from the log times: a game that takes no input at all is then noticed after 15 to 25 s, not about 8 s. For a sort of 36 it is about 30 s, and can be about 46 s (calculated): on a byte-identical Frame each 1.5 s wait is made twice. A game that shows nothing new has its own check, Frozen Frames.

## How often

Sushi's Swaps, sent back to back at about 95 ms a drag, 2026-12-23:

|                              | lost              | busy stretches over 62 ms |
| ---------------------------- | ----------------- | ------------------------- |
| game open for about two days | 7.1 % (51 of 720) | 2.75 a second             |
| about 1.3 h after a restart  | 2.4 % (21 of 864) | 0.71 a second             |

- After the restart all 58 lost drags of the sitting (three timings) overlapped a busy stretch over 62 ms, against 15 to 28 % of the drags that landed.
- **Not proven:** that the hours the game has been open cause the stalls. It is one restart, and the display scaling and the backend build changed too.
- **Not known:** what the game is busy with, and how often other Scripts lose input. They use the same drag, so they are probably affected. Only Sushi's was measured.

**A read between two drags loses far fewer.** From the logs of 15 back-to-back sorts, in five Cook Runs and one Spice Run of 2026-12-30 and 2026-12-31 (#836), all with the same drag:

| Drags                                                   | Lost on the first send       |
| ------------------------------------------------------- | ---------------------------- |
| Sort Swaps, back to back (next press about 31 ms later) | 21 % (121 of 572)            |
| Burst Merges with a Wind chain, a read after each       | 1.9 % (12 of 643)            |
| Organize, a read after each (estimated from time)       | at most about 4 % (8 of 219) |

- Back to back, a lost Swap never came alone: 19 streaks, of 2 (eleven times) up to 13. That fits a release and the next press falling into one frame, which loses both.
- With 2 sends of one Swap, about 1 in 340 failed twice. With 4, a sort of 36 Swaps ends right on its first plan about 99 % of the time: **calculated, not measured**.

**The sort with a read after each Swap, live on 2026-12-31** (#836, ADR 0123; the look after a resend was still 0.6 s):

| Pass                     | Drags         | Sent again | Time   |
| ------------------------ | ------------- | ---------- | ------ |
| first sort of a Cook Run | 37 Swaps      | 1          | 11.9 s |
| second sort of that Run  | 33 Swaps      | 1          | 10.6 s |
| one Organize             | 54 Move/Swaps | none       | 11.5 s |

2 of 124 were lost on the first send (1.6 %), and every pass ended right with no re-plan. Three passes are a small sample.

**What the gap does, live on 2026-12-31** (#840, `general.debug.sushiSwapPace`: one Run, the ways in turns, on pairs that share no Slot; hours since the game started: unknown):

| After each release                     | Swaps | Lost        | Streaks           | Send, s a Swap |
| -------------------------------------- | ----- | ----------- | ----------------- | -------------- |
| gap 31 ms (the old batch)              | 240   | 42 (17.5 %) | 2 x12, 3 x2, 4 x3 | 0.096          |
| gap 60 ms                              | 240   | 3 (1.3 %)   | 1 x1, 2 x1        | 0.128          |
| gap 100 ms                             | 240   | 2 (0.8 %)   | 1 x2              | 0.175          |
| gap 155 ms                             | 240   | 14 (5.8 %)  | 2 x4, 3 x2        | 0.224          |
| watch the two Slots, none sent again   | 240   | 2 (0.8 %)   | 1 x2              | 0.204          |
| whole-Board read after each (ADR 0123) | 240   | 0           | none              | 0.235          |

- **The losses do not fall steadily with the gap.** 155 ms lost more than 60 and 100 ms, in streaks. Unexplained; a `guess` is that the send cycle beats against the game's frame time.

**A second Run the same day**, with the gaps near 60 ms (`{ "gaps": [45, 60, 75, 90] }`), 240 Swaps a way:

| After each release                           | Lost  | s a Swap |
| -------------------------------------------- | ----- | -------- |
| gap 45 ms                                    | 3.8 % | 0.112    |
| gap 60 ms                                    | 2.9 % | 0.128    |
| gap 75 ms                                    | 1.7 % | 0.143    |
| gap 90 ms                                    | 2.5 % | 0.159    |
| watch the two Slots, none sent again         | 4.2 % | 0.266    |
| whole-Board read after each (ADR 0123)       | 0.4 % | 0.298    |
| the sort: a batch at 60 ms, repairs included | 3.8 % | 0.177    |

- For 36 Swaps the sort takes 6.4 s, against 10.7 s with a read after each in the same Run.
- 60 ms lost 1.3 % in the first Run and 2.9 % in this one. The rates move between Runs, and no gap from 45 to 90 ms is clearly best.

## Clicks

- **A click can show late.** Two clicks on AUTO did not show within half a second (seen live, #411). `keepAuto` in `scripts/game-nav/auto.ts` waits up to 2 s before it clicks again, and is the pattern for a toggle. It is the one helper for AUTO, on or off: a Script never clicks AUTO itself (ADR 0111).
- **AUTO is not read under the game menu.** `readAuto` throws while the menu shows, and so do `setAuto` and `keepAuto` (#749). Whether the menu covers or dims the AUTO button is **unknown**: the repo has no Frame with both. To settle it, keep a Frame of a map with the game menu open, once with AUTO on and once with it off. A Run keeps one by itself when it meets the menu there: `game-menu-over-auto-*.png` in the Queue item's folder of Kept Frames.
- **Escape is a toggle too.** With no panel open it opens the game menu, which can show late (#526). `closePanels` in `game-nav/world-map.ts` waits up to 1.5 s for the menu, and sends another Escape only while the menu still shows, 3 at most. It answers false when the menu is still open then, and no trip starts from there (#749). The menu is told by one image, so the log then has the place and score of the match, and the Run keeps a Frame, `game-menu-stays-*.png`, to tell a real menu from a wrong match. An Escape that is lost with a panel open is not noticed there; the Script has to read its own screen. The Research screen once stayed open on every Escape sent in 7 minutes (seen live, #550; why is **unknown**), and a click on its EXIT closed it: `clearingResearch` in `world7/research/research-screen.ts` does that after the Escape.
- A single click should survive a stall where the game acts on the release, because press and release are at the same point (from the game code; 849 Cook clicks in one soak had no miss). A target that acts while the button is held can miss it.
- **Fast repeated clicks can merge into fewer** (from the game code, not measured). Do not count clicks sent; read the count.
- **Never click a picked character of the main menu again:** the second click presses Play (game code). `freeze/pick-character.ts` clicks a place only while its character's feet are on the Frame, which the picked one's are not, and goes back to the page when no panel came.
- **One click can count twice.** Some of the game's timers act while the button is down, besides the click's own release. The page arrows of the Spare places in Construction do: a timer runs every second, and a click that is held when it does turns two pages (game code, #627; 10 of 146 clicks held for 80 ms). The second turn can show after a Frame with the right page. A **shorter** hold makes it rarer: held for 10 ms, 1 of 101 clicks turned two pages and none was lost (live, 2026-12-25). Only reads make it safe: `openSparePage` in `world3/construction/way-in.ts` ([ADR 0084](adr/0084-a-construction-mode-acts-only-on-the-page-it-names.md)).
- **Lost clicks must not read as "nothing to do".** A Cook round gives up after 3 presses that showed no sushi, which a burst of losses reaches easily. So it tells the loop how many presses were lost, and the loop plays another round, 5 in a row at most, before it ends and names the presses (`cook-loop.ts`, ADR 0121).
- **Holding a button can be the fast click.** The game repeats some buttons while the mouse is down (`_customEvent_HoldDownLol` in its code). Sushi's Cook button does: one hold of 3000 ms made about 45 Cooks, about 15 a second, against about 4.7 with one press and one read per Cook (one live try, #829; the rate beyond that is a `guess`). Use `game.click(point, { holdTime })`; a stop releases the button. How many it made is only known from a read. `cookRound` in `world7/sushi-station/cook.ts` is the pattern: each round (each fill of the Board) starts with one press that is read, then come a hold sized from what is left, a read, and another hold. With the Cook bonus owned a Cook can come out higher than the bar's Tier, so one press does not prove the bar: its Tier is read before the round's first hold, and while it does not read there is no hold. A read right after a hold can miss its last Cooks: the drop in fuel tells how many there were, and they are waited for before the round goes on or ends. A hold with no result is read back and followed by one press; after 3 lost holds in a round, or when the round's holds never made more than one Cook, it only presses.
- For `hover`, see its comment in `src/bun/game/game.ts`.

## What does not help

Tried live in #292. Do not try these again without a new reason:

| Tried                                                   | Result                                                                                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| a longer hold (155 ms)                                  | no clear gain: 6.3 % lost against 7.9 %                                                                                       |
| a longer gap between drags, of about 155 ms             | fewer losses on the old game (2.6 % against 7.9 %), none fewer after the restart (2.4 % against 2.4 %), at 125 ms more a drag |
| press and move sent together, with a gap of about 55 ms | failed the mark set beforehand: 3.1 % against 7.1 % on the old game, 1.9 % against 2.4 % after the restart (may be chance)    |
| fewer captures                                          | captures do not raise the losses: 6.1 % with about 5 a second, 9.3 % without, in the same run                                 |

**A gap of 60 ms does help**, against what this table once said of longer gaps in general. #292 measured 155 ms on a day when 31 ms lost 2.4 to 7.9 %. On 2026-12-31 31 ms lost 17.5 %, 60 ms 1.3 %, 100 ms 0.8 % and 155 ms 5.8 % (the table above). Both stand: 155 ms is a poor choice in each, and what 60 ms does on a day like that of #292 is not known.

No fixed timing removes the losses, so a redo is needed with every one of them. A drag that waits for a pause in the game's main thread was not tried.

## What to use

**For one drag, use `checkedDrag`** in `src/bun/scripts/_shared/checked-drag.ts`. Give it the drag, a read of the result, and a judge that says `landed`, `unchanged` or `other`. It reads until the drag landed or 1.5 s are over, and sends it again only on `unchanged`, 3 times at most. It returns the outcome and how often it sent; what to do on `unchanged` or `other` is the Script's to decide.

- **The judge compares with a read from before the drag**, and names what only this drag can have changed. `general/cards/card-navigation.ts` (where a header lies) and `world6/farming/bean-trading-get-tickets.ts` (which inventory slots are empty) are the examples. Both were built on a fake Game and not yet checked in the live game (2026-12-23, #483).
- **A drag that cannot change anything looks lost**, such as one on a list that is at its end. Do not make `unchanged` an error where that can happen.

**For one click that brings about a state, use `reachState`** in `src/bun/scripts/_shared/reach-state.ts` ([ADR 0064](adr/0064-a-screen-is-read-before-and-after-each-click.md)): a tab, a switch, a panel, a button that turns into another one. Give it a read of the state, the state you want and the point. It clicks only on a state it can read, waits 3.5 s for the change, and clicks again only while the state still reads as before, 3 times at most. It answers `there`, `unchanged` or `unknown` (it cannot be told); on the last two the caller stops and names the step. **A state that can pass before the first look needs a second sign**: a Building that is Full a second after it went into its Build slot shows BUILD again, as before the click, so the `buildings` mode reads the Build slot too (#599).

- **The read says null when it cannot tell**, and never takes that for "off". Read a switch on both of its sides.
- **Where the same button does different things, give `from`**: the one state in which the click does what you mean. On any other one nothing is clicked. The button of a **Building**'s panel finishes, pays, puts in and takes out.
- **A state that is neither the old nor the wanted one** gets no second click: the answer is `unknown`, with the state.
- `world3/construction/construction-screen.ts` has the first reads made for it, tested on saved Frames.

**To open a screen by its button on the Codex's Quick Ref tab, use `openByQuickRef`** in `src/bun/scripts/_shared/quick-ref-way-in.ts`: give it the button's point and how to tell that the screen is open. It reads before each click and tries 3 times. What a screen needs before anything is clicked in it stays with its Script, as Construction's trash read does in `world3/construction/way-in.ts` ([ADR 0084](adr/0084-a-construction-mode-acts-only-on-the-page-it-names.md)).

Some Scripts have their own loop, because their read does more than check the drag:

- **A read that also carries a plan's timing:** `carryOut` in `world7/sushi-station/carry-out.ts`. It waits 1.5 s at most for a change (ADR 0037), sends the drag once more if nothing changed, then plans again.
- **A sort's Swaps:** `createSortCarrier` in `world7/sushi-station/carry-sort.ts`. All go as one batch 60 ms apart with one read at the end (`carryBatch`, ADR 0124); what a settled read shows missing is repaired on `carryOut` with up to 4 sends of one drag. A Swap sent again is watched 1.5 s more: the first send may only have shown late, and then the second one swaps back (ADR 0123).
- **A drag that may lose only its end:** `world7/research/lens-player.ts`. It drops the Lens again from the places where it can lie.
- **A drag that may end beside its target:** `world7/research/shape-player.ts`. It drags on from where the thing now lies.

Drags whose result is not checked today:

- the first drag of the Compass Scripts, and the second one of `centerNode` in `class-specific/compass/compass-utils.ts`
- `world6/farming/bean-trading-trade-crops.ts`, which only waits for the trade dialog and stops when it does not come

## A frozen game is something else

A stall ends by itself after a second at most, as far as measured, and the game takes input again. In a frozen game the game's own loop has stopped, and no redo helps. The app notices it with a Freeze check and can end it with a Game restart, which is switched off until the player turns it on: see [the Game restart](agents/game-restart.md) (#451). A Script does not restart the game, and nothing restarts a running game to lose fewer drags. After a restart for a freeze, losses should be back at about 2 %, as in the one restart measured. They do not go to zero.
