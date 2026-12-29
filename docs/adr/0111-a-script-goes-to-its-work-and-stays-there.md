# A Script goes to its work and stays there

_Amended by ADR 0119: "stop after this Cycle" went with the Sushi Station's Auto._

_#777. Supersedes ADR 0110, 0115 and 0116, and the way home of ADR 0117 (its stop of an **Auto** after the **Cycle** stands). Amends ADR 0055 and 0073 (no way back), and 0051 and 0091 (no way home is kept over a restart of the app)._

Research, Minehead and the Sushi Station work in the World 7 town, and an **Observation trip** on maps all over the world. Until now each **Run** brought the character back to the map it was on, with AUTO as it was. That needed a record on disk, an order between the three **Autos**, a rule to stay in the town, and a map known for certain before a **Run** could start. A **Run** refused to work when it could not tell where home was.

The owner decided (#777):

> remove the code that returns "home" for now we dont need it, flow should be
> we teleport (if needed) to place where we do thing (in our case t7 town), then we do our task, and close it,
> dont move back, it should not be ur responsibility

On AUTO:

> we shouild turn auto off when starting the script, why? nether minehead or research needs it, and research can move along the map so we should make sure its always off at the begiging

And on Minehead:

> minehead should not decide on auto, besides putting it off when u start running,

> ur flow should be u start the script, u teleport to town w7 if needed, u put auto off make sure its off, do ur thing, and leave, no going back, no putting auto back, nothing

## The rule

A **Run** that has something to do:

1. **travels only if the character is not there already.**
2. **puts AUTO off and reads it back as off**, once, before the work, also when no TELEPORT was needed. The log says what it found: "AUTO was on: turned off" or "AUTO is off already". AUTO decides nothing, it is not read before the TELEPORT, and no **Script** here turns it on. _(Amended by #818: the one **Script** whose job is to turn AUTO on is the helper `general.debug.auto`, which only a person starts, never an **Auto**, the **Queue** by itself, the **Due list** or an alert; the W6 Boss Farmer goes on using AUTO within its own fight.)_
3. **works**, and closes the panels, also when the work fails.
4. **ends there.** Its last line names the map.

A **Run** with nothing due sends no input. _(Amended by ADR 0113: a Research Run for the **Lenses** or the **Grid shapes** goes to the town and opens the Research screen first, since only the screen says whether the **Save** still holds. When nothing has to move it ends there with no drag.)_ After a stop, on Frozen Frames and while an unfinished **Minehead game** stands no more is sent.

**The order of 1 and 2** is the one the owner typed last: teleport, then AUTO off. The other text says "always off at the begiging"; before the work is the beginning in that sense. The trips before this put AUTO off before they left and again after each arrival. To change the order for every **Script**, set the constant `AUTO_OFF` in `go-away.ts` to `"before-teleport"`; both orders are tested.

On an **Observation trip** the first arrival is where AUTO goes off, and it stays off for the maps after it. When no TELEPORT of the trip works, there is no work and AUTO is left alone.

- **Where an earlier Run left the character does not matter.** No **Auto** waits for another one, and nothing is kept for a next **Run**.
- **The work's own screen is the proof of the town, not the world map.** When the world map does not tell where the character is, or TELEPORT did nothing, the log warns, AUTO goes off, and the **Run** looks for its way in all the same. If that does not open, the **Run** fails with what it saw. _(Amended by ADR 0113 for Research: a TELEPORT that did nothing ends the **Run**, and an **Observation trip** needs the world map's word.)_
- **Under a game menu that does not close** there is no click on AUTO and no TELEPORT, and the **Run** ends with that text (#749).
- **A character that carries a teleport bane or is in its form** works only when it stands in the town already.
- **After a Game restart** a **Run** still waits for a Save the restarted game wrote. The Save says what is due and whether a TELEPORT is safe.
- **An unfinished Minehead game is played on first**: while it stands, every click is a move in it. A **Run** that only finishes a game does not touch AUTO.

All of it is in `src/bun/scripts/_shared/away/go-away.ts`; what is done about AUTO is one function there, `putAutoOff`.

**`keepAuto` in `src/bun/scripts/game-nav/auto.ts` is the one helper that reads AUTO, sets it and sees it set.** Work **Scripts** call it with "off" on arrival, through `goAway`; `general.debug.auto` is the way to "on" by hand; a later **Script** that needs AUTO on calls `keepAuto` too, never a click of its own. _(#818. The W6 Boss Farmer is older and calls `setAuto` beside it, which clicks and does not look again.)_

## Considered

- **AUTO off only when a trip needs it.** Rejected by the owner, see above.
- **Remove the Queue's and the Daily Auto's side too** (a step that says `away`, what the **Queue** has before an item's next **Run**). Left as it is: no Script uses it now.

## Consequences

- A character that fought somewhere stands in the town with AUTO off after a **Run**, until the player sends it back.
- The next **Cycle** of an **Auto** needs no TELEPORT when the last one ended in the town.
- "stop at home" on the Sushi Station's page is "stop after this Cycle". Its last **Run** sends nothing.
- After a Game restart the app itself, not a **Script**, turns AUTO on when it was on in the Frame of the proof (#461). The next **Run** that has something to do puts it off.
- `left-character.json` in the data folder is not read any more. One that is there stays, and does nothing.
- Summaries of **Minehead Cycles** from before this can carry `auto`; it is not read.

## Not verified

Built without the game. A TELEPORT sent with AUTO still on was not seen live.
