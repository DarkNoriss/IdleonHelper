# The app remembers the Cog board it laid until a Save shows it, and a half laid board stays

_#475, on the findings of #463, #466 and #468. Read in the game's code where it says so. The `board` mode is built (#519); laid live on 2026-12-24 in 20 drags, after which the Save had every Cog where the plan put it._

A **Save** is up to about 5 minutes behind the **Game window**. After a drag the app therefore remembers where every **Cog** lies and plans from that, until a **Save** written later shows it. A **Run** that stops in the middle of laying leaves the **Cog board** as it is: nothing is put back, and the next plan starts from there.

## How a plan is laid

1. **Before the first drag**: the Cog tab is open, trash and Place Flags read "off", and the three totals on the screen agree within 1% with what the rules give for the board the app knows. If they do not, the next **Save** decides.
2. **Order**: **Side columns**, then characters, then the rest page by page. The fewest drags come first, then the fewest page turns. A **Player cog**'s two drags and an Excogia square's four are made one after the other.
3. **A character from a maker** goes to a free **Spare place** first, with the shelf open. With the shelf closed it then swaps with the **Cog** on its place. The way back is the same, the other way round. With no free **Spare place** it stays where it is.
   The order is `orderDrags` in `src/shared/construction/cog-drags.ts` (#518): each drag with its two places, whether the shelf must be open and the page that must show. Where a **Cog** ends among the **Spare places** is not planned, as it counts for nothing.
   **While Cogs are moved trash is off and the Cog shelf is shut, except for a drag with a maker at one end.** Never a drag of the **Cog board** or a **Side column** with the shelf open: it lies over the board. That is the supervisor's rule; trash is read before every send, and a test holds both.
4. **Each drag is checked** by its two places, with `checkedDrag`: both changed is landed, neither is lost and sent again, up to 3 times in all. If only one changed, the laying stops.
5. **Two Cogs that look alike**, picture and printed number, show no change when they swap. Such a drag is sent once and never again, as a second one would undo the first. The totals and the next **Save** tell whether it landed.
6. **At the end** the three totals must be within 1% of the plan.

When a drag fails for good, or the totals are wrong at the end, nothing more is moved until a **Save** written after the last drag. If it shows the **Cogs** elsewhere, the board is planned again from it, once in a **Run**. If it shows them as planned, the formula is off: the board stays, and the log says so.

## When a Save counts as newer

When its game data first reached the app at least 10 seconds after the last drag, collect or trash. This is what the Research **Script** does. A **Save** from the cache, or the same game data built again, does not count. **Cogs** collected since are remembered as "unknown" on their **Spare places**, and are neither moved nor trashed.

**Trashing needs a second proof**, as it is for good and the player may have moved something since that **Save**. In all three display modes the number printed on the **Cog** must be the one the **Save** gives for it. A number that does not read is a no. How a page of them is read, and what holds as proof, is in ADR 0081.

## Considered

- **Wait for a newer Save after every laying.** Simple, but it holds the game for up to 5 minutes each time, also when all went well.
- **Read the whole board from the screen.** The pictures tell a **Cog**'s kind but not its boost, and many look alike.
- **Send all drags and check once at the end**, as the Sushi Station's **Arrangement** does. Saves perhaps half of about 10 seconds, but a lost drag then sends every later drag of its chain wrong, and the totals do not say which.
- **Put the old board back** after a failure or a stop. It needs as many drags as were made, can fail in the same way, and an unfinished board is a valid one.
- **Finish the laying, or a square of four, after the player stops the Run.** A stop must stop. At worst an Excogia square gives no bonus until the next **Run**.

## Consequences

- The memory lasts while the app runs. After a restart the check of the totals has to notice an old **Save**. It cannot notice a change that leaves the totals alone.
- The totals are read by line (`readTotals`) and held against the range of numbers that the game prints that way, 1% wider. The middle one is the characters' XP bonus, not Construction EXP.
- A place is told by strips of its picture and of its printed number (`cog-places.ts`), with the Cogs set to show the build rate. A Flag's label hides a place's strips; the other place then tells alone.
- The board that lay there before the app's first drag ever is kept once in `<userData>/construction`, as the Untouched board. Characters are in it as a number made of the name.
- A laying of 40 to 60 drags takes about 10 seconds for the drags, page turns not counted (from the median of 188 ms a checked drag).
- **A lost drag can open a Cog's box** beside its end point, over the places right of it, for the same reason as the next point: seen at 2 of the 4 lost drags of 24 on 2026-12-24, and at none that landed. So after a drag that did not land the Script clicks beside the board, looks again, and only then judges. That such a click closes the box is a `guess` from the Flag's box; the next drag did close it.
- **Never drag with trash on.** A drag whose press and release fall into one stall acts as a click on its end point (ADR 0070), and with trash on a click destroys the **Cog** there (game code).
- The number on a Cog is not read as a line, as bright parts of the picture run into it. Each letter that the Save gives is looked for where it must stand (`cog-numbers.ts`, #520). **The letters stand at one of two spacings**, and all of one number at the same: the game keeps the spacing on the font, the world map sets it to -1 for its Royal resources and does not set it back (game code). Both were seen live: 0 on 2026-12-23, -1 a day later. Frames of only one of them once made the proof refuse every Cog.
- Every Small cog prints a 0. Its picture stands for the number: shape and colour together tell its kind. Eleven kinds were seen on real Frames; one of another kind is never trashed.
- Pages of Spare places turn only while trash is off.
- Seen live on 2026-12-24: drags onto the board, onto a taken place, from a maker and into a **Side column**. The first drag moved the totals as planned.
