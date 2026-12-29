# A left character has a way home with no Cycle, and Auto can stop at home

_"Stop after this Cycle" and the one-use modes went with the Sushi Station's Auto (ADR 0119)._

Status: the way home is superseded by ADR 0111. "Stop at home" stands as "stop after this Cycle": how the **Queue** ends the **Auto** is as written here, but its last **Run** sends nothing.

_#753. Extends ADR 0115 (a Sushi **Cycle** brings the character back to its map) and uses its record (ADR 0110)._

ADR 0115 brings the character home at the end of each **Cycle** and keeps a record when a stop cuts one off. Its live check showed what was missing: under the **Fill hold** the next **Cycle** starts within a second, so a stop by hand lands in it and leaves the character in the World 7 town with AUTO off. Only another **Cycle** brought it home. The one-use modes (merge, wind, park, upgrade) went to the town and stayed there, with no record.

## The way home

Two modes of the Sushi **Script** play nothing and follow the record: `home`, by the page's button, and `last`, the last **Run** of an **Auto** that is to stop at home. They look on the world map where the character stands:

- **On a map of the record**: the station is closed, the character goes to its own map, AUTO is set to what the record says, and the record is removed.
- **On its own map already** (a Game restart can put it there): only AUTO is set. That needs no teleport, so the teleport bane or a form does not keep it from being done.
- **On any other map**: it was moved since. It stays, AUTO is left alone, and the record is dropped with a warning that names what AUTO was.
- **No record**: no input, and the log says so. But a **Run** that a freeze cut off can have kept its way home in memory with no record left: that is followed first, and brings the character home.

Nothing is sent, and the record stays, when another character is in play, when Research or Minehead has the character by the order of ADR 0115, or when no Save of a restarted game came. The record also stays when a teleport would do harm or the way home fails.

The page shows the button, with where the character was left, only while a record exists that is young enough to follow and nothing of the Sushi **Script** is in the **Queue**: every **Run** that makes the trip writes the record, and brings the character home itself. The main process publishes the record as state (`sushiLeft`) each time it changes, with the time until which it is followed, so the page asks for nothing.

## Stop at home

While **Auto** is in the **Queue** the page has "stop at home" instead. It gives the **Queue item** the args of `last` and asks for that **Run** next. The **Cycle** in progress keeps its own args and plays to its end; `last` comes right after it, before what waits in the **Queue** (only a step that the Daily plan asks for after the press goes first; the plan does not ask for the Station's own step while the **Cycle** or `last` plays, but it can when the **Queue** is paused or Blocked between the two), and the item is out. Between two **Cycles** `last` comes at once. An **Auto** that an app start brought back waits for a new Save first (ADR 0091), and so does its `last`; the × on the auto button still takes it out meanwhile. So:

- The moment of the press does not matter: no **Cycle** starts after it.
- A **Cycle** that failed or froze and left the character away is followed by a way home, not by another **Cycle**.
- The item is no **Auto** any more from the press on, so an app start does not bring it back (ADR 0091), and a rule that keeps the character in the town for a next **Cycle** finds that none comes.

`last` tries once. The item leaves the **Queue** with it whether or not the character got home; after a failure the record stays, and with it the page's "home".

Around it:

- **For the Daily Auto the player took the Auto out**, as with a ×: its plan does not put it back until the player asks (ADR 0091). An ask for a **Cycle** that has not started is dropped, and the step is skipped and can be asked for again. A freeze, or a pause that is resumed, can hand the ask of a **Cycle** in progress to `last`, which then comes in its place: it says of its work "failed, may be tried again".
- **A Cycle in progress that no plan asked for** still counts as the work of the Station's step (#772): the Daily plan asks for no second one beside it. After `last` the Due list says whether the step is over. If it is still due, as after a **Cycle** that failed, it is skipped, as its Auto is off; it is played only when the player asked for the Auto again after the press, with "run today's now" or by turning the Daily Auto on.
- **The Daily Auto borrowed the Auto** for one step ("run today's now" while it is off): it leaves alone an item that is no **Auto** any more, so `last` plays there too.
- **Settings that a page sends late** do not turn the item back into an **Auto**: the main process refuses new args for an item with `last` to come.
- **"clear all" during the Cycle** drops what was asked for after the **Run** in progress. `last` is asked for again at once.

The **Queue** engine had new args and "run next" already. New is only `endAuto`, which gives an item its last args and tells the others what a × tells them. The other stops (× and "click to stop", pause, "clear all", panic) stay as they are: no input after them, the record kept, a warning. The warning now names the way home.

## The one-use modes make the trip of a Cycle

Merge, wind, park and upgrade write the record, go to the town, work, put MOVE mode right, close the station and come home, with the same rules for a stop and for another Auto's character. A **Run** that finds no trip possible fails with that reason and plays nothing.

## Considered

- **A flag on the Queue item, "ends after this Run".** Rejected: the engine does not know whether the character is home, so a **Cycle** that failed on its way would end the item with the character away.
- **Let the hard stop walk home.** Rejected: a stop has to send no more input, at once.
- **Only say on the page that the one-use modes leave the character in the town.** Rejected: an Auto that runs after one takes the town for the character's own map.

## Consequences

- A one-use mode costs a teleport each way, and needs a Save, `park` too: without one the character's map is not known.
- After a Game restart a one-use mode waits for a Save the restarted game wrote, 6 minutes at most, as a **Cycle** does.
- "stop at home" cannot be taken back; **Auto** is started again instead.
- A pause after "stop at home" ends the item when the **Cycle** in progress is its first since the app started: it is no **Auto** any more, and the **Queue** remembers only in memory which items have come back before. `last` does not play then. The character stays where it is; the record and the page's "home" remain.
- Known: a record that grows older than 24 hours leaves the page without a word. The warning that names the character's own map and what AUTO was is logged only when something reads the record next: a **Run**, another Auto, or the next app start.
- Between a hard stop and the button nobody waits for the record (ADR 0115): an Auto that runs then can take the town for the character's own map. The record still stands, and the button still brings the character home.

## Not verified

Built without the game. The way home by the record was seen live inside a **Cycle** after a stop (#740), not alone.
