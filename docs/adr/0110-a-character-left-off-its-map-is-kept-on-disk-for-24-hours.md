# A character left off its map is kept on disk, and brought home for 24 hours

_#723, relates to #673. Amends ADR 0051 (what Research keeps over a restart of the app) and ADR 0091 (Autos come back after an app start)._

**Research Auto** and **Minehead Auto** take the character off its map with AUTO off and bring it back at the end of their **Cycle**. Where it belongs and whether AUTO was on was known only to the running app. Since ADR 0091 an Auto comes back by itself after the app died, and its first Cycle would take the desk's map for the character's own and leave it there, AUTO off, for good.

So the record of the trip (which character, the maps it may stand on, its own map, AUTO before) is on disk too, with the **Queue item**'s id and the PC's time of the write: `left-character.json` in `research` and in `minehead` in the data folder.

- **It is on disk before the input.** The write is synchronous and flushed (a new file in the place of the old one) before AUTO goes off and before each TELEPORT. It is removed once the character is home with AUTO as it was.
- **The screen decides, not the Save.** The next Run looks on the world map whether the character stands on one of the record's maps. If so it brings it home, also when nothing else is due. If not, or with another character in play, the record is dropped once a Run takes a trip. A Save does not drop it: the first ones after an app death can be from before the trip.
- **It is followed for 24 hours**, by the PC's clock, from its last write. An older one is dropped before any input for it, and the log names the own map and AUTO, for the player to put right. The number (`HONOURED_MS`) is a choice the user may change: longer covers an app that stayed closed over a weekend, shorter is safer against a character that the player left on a trip map on purpose. It holds while the app runs as well.
- **A file that does not read is dropped** in the same way; the log has its text.
- **A Game restart keeps the record, in memory and on disk, for every Auto** (Minehead and the Sushi Station since #739; before that only Research). The game comes back with the character on the map of its last **Local save**, at most about 30 s old, and with AUTO off (#461), so the trip's map must not become the character's own (#457). When the game puts it elsewhere, the look on the world map drops the record. A trip's map is often the World 7 town. That the game brings a character back into that town as it does on other maps is a guess from what #461 found for normal maps; the look decides either way. A **Run** that the freeze cut off also keeps its way home in memory: the next Run follows that one, and drops the record once the character is home, so it is brought back once.
- **After a Game restart AUTO comes back on the own map too** (#759). The restarted game can put the character on its own map, with AUTO off. The Game restart therefore marks the record, in memory and on disk; the time of its last write stays, and the next write of a trip has no mark. When the character in play stands on the record's own map and the record is marked, the Run sets AUTO as the record has it, reads it back, and then drops the record. Without the mark, on another map or with another character, AUTO is left as it reads: the player may have brought the character there and want AUTO off. When AUTO cannot be set, as under an open game menu, where it is neither read nor clicked (#749), the log says what it was, the player sets it, and the record is dropped all the same. The app counts a game that came back as restarted also when it cannot tell, so the mark is set then too. Where a restarted game puts a character that stood in the World 7 town, that town or its own map, is a `guess`; both are covered.
- **A player's stop** of Research Auto drops the record: where the character stays is theirs. Minehead keeps its record over a stop, in memory as before and so on disk. A stop because the game froze is not the player's: Research keeps the record then, until its Run has started over.
- **Neither Auto moves a character the other has away.** Research's state is published at the app start with the kept item's id, so Minehead waits for it before Research has run once. Research now waits for Minehead in the same way, unless it has a way home of its own: then it goes first, so that the two never wait for each other.

## With the game closed

A kept record sends nothing by itself; only a Run follows it. An Auto that came back waits in the Queue until a Save shows the game's clock past that of the first Save from the server after the app start (`src/bun/queue/new-game-clock.ts`). A closed game writes no such Save, so nothing is sent, and the 24 hours go on. An Auto that the player starts by hand does not wait for that (ADR 0091).

## Research over a Game restart (#723)

In the first version of this change the file was removed at the Game restart while the memory kept the record. That window is closed: the file stays, with the time of its last write, so the 24 hours do not start anew. The window went

- **from** the moment the Scripts are told that the game is back, before the **Queue** goes on,
- **over** the wait for the Queue to reach Research's item, and the wait for a Save the restarted game wrote (6 minutes a Run, then another Run 5 minutes later),
- **to** the next Run's first write: after it has found the character on the world map and read AUTO, before its first input for AUTO or TELEPORT.

It had no upper limit, as a paused Queue or a Save that does not come makes it longer. After a Run that was cut off it was wider still: the next Run brings the character home before that first write, so the old record was never on disk again.

A small gap stays there, after a freeze without a Game restart (with one, the mark of #759 closes it). That way home does not write its own steps. If the app dies after its TELEPORT home and before AUTO is on again, the record names only the trip's map, is dropped, and the character stands on its own map with AUTO off.

## Considered

- **Drop it when a Save shows the character elsewhere.** Rejected: see above, it could drop a good record right after the app death it is for.
- **No limit in time.** Rejected: in memory the record lived as long as the app. On disk it could meet, days later, a character put there on purpose.
- **Write in the background.** Rejected: a write in flight when the app dies is the same gap.
- **Set AUTO back on the own map without a mark** (#759). Rejected: the record cannot tell a Game restart from a player who brought the character home and wants AUTO off.

## Consequences

- Each write holds the Bun main thread. A desk Cycle makes 4, each under 400 bytes; the gate's test counts them. Timed, 40 writes on the build PC's disk took 2.4 ms in the median and 4.0 ms at most (`kept-stranded.perf.test.ts`, bound 50 ms, ADR 0014). A slower disk was not measured.
- When the write fails the log says so and the trip goes on, with the way home in memory only.
- The one-use Research modes keep no record on disk. The **Sushi Station**'s **Auto** has kept one since ADR 0115, which also orders the three Autos.
