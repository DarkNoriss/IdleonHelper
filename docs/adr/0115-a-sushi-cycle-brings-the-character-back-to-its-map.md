# A Sushi Cycle brings the character back to its map

Status: superseded by ADR 0111.

_#740. Extends ADR 0055 (the shared way off a map and back) and ADR 0110 (its record on disk) to the Sushi Station's **Auto**. Amended by ADR 0116: the character stays in the town when the next **Cycle** comes right after._

**Auto** took the active character to the World 7 town for a **Cycle** and left it there with the station open. A character that fought with AUTO on stood in the town from the first **Cycle** on, and an Auto that ran after it took the town for the character's own map.

The owner decided: "detect what we do before doing auto, always return to what we did". So each **Cycle** reads the character's map and AUTO before it goes, plays in the town with AUTO off, and brings the character back to that map with AUTO as it was. It uses the same go-away as Research and Minehead, in the **Daily plan** and alone alike.

- **The Cycle ends at home.** Its **Cycle summary** is made after the trip back. A trip back that fails makes the **Cycle** a failed one, which comes back in 5 minutes and tries it again.
- **A Cycle that fails brings the character back.** A stop, Frozen Frames and an unfinished **Minehead game** end where they are, with no more input, and the log says where the character was left. The next **Cycle** brings it home at its end.
- **No trip, no Cycle.** When the map is not certain, or a teleport would do harm, the **Cycle** fails with that reason and nothing is played.
- **An unfinished Minehead game gets no input.** It is asked for before the trip, and again before each time the screen is cleared. When one stands the character stays where it is.
- **The station is closed before the character leaves the town**, seen by its tabs. What a **Cycle** left to clean up in the station (MOVE mode) is done before that: at the end of the **Run** the same click would land on the character's own map.
- **The record is in `sushi/left-character.json`**, with the rules of ADR 0110. As with Minehead, a player's stop keeps it, and so does a Game restart (#739). A **Cycle** that the freeze cut off also keeps its way home in memory over that restart; the next one follows that, and then drops the record.

## Three Autos, one character

None moves a character that another one has away, or it would take the trip's map for home. Two can still hold a record at once, when one ran while the other was not in the **Queue**. If each waited for the other, neither would run again. So they bring it home in a fixed order: Research with a record of its own for that character waits for nobody, then Minehead, then the Sushi Station. The rule is in one place, `src/bun/scripts/world7/who-has-character.ts`.

An Auto that left the **Queue** brings nothing back, so nobody waits for it. The same goes for an Auto without a record: a player's stop drops that of Research, and one older than 24 hours is dropped by whoever asks first.

A **Cycle** that finds the character away says in one warning which Auto has it, plays nothing, and looks again in 5 minutes.

## Considered

- **Return only at the end of the Daily plan, or when the next Cycle is far off.** Fewer teleports. Rejected by the owner's "always".
- **The last to leave brings it home first**, by the time of the records. It undoes nested trips exactly. Rejected for now: it changes the order Research and Minehead already have, for a case that needs an Auto taken out of the **Queue** in the middle of a trip.

## Consequences

- Each **Cycle** costs a teleport each way, and the looks at the world map around them. **Cycles** come every 60 minutes or sooner. Under the **Fill hold** one can follow the other at once, and the character then goes home in between.
- A **Cycle** that waits for fuel or a Combo window keeps the character away for its whole length.
- After a Game restart the first **Cycle** waits for a Save the restarted game wrote, 6 minutes at most, as Research and Minehead do.
- The walk that looks for the station's label happens only in the town. The one-use modes of the Sushi Station make the same trip since ADR 0117.

## Not known

- Whether the game keeps AUTO across a teleport. AUTO is read and set again, so nothing depends on it.
- Whether Escape always closes the station. It is sent up to 3 times while the tabs show; if the station stays open the **Cycle** fails and says so.
- Whether the game limits how often a character can teleport. No limit has been seen.
