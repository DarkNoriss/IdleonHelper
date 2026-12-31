# A lost drag is read back and sent again, not prevented

_Amended by ADR 0123: Sushi's **Swaps** are no longer sent back to back, as live 21 % of them were lost that way. Amended by ADR 0124: a sort sends them 60 ms apart, where 1.3 % were lost, and repairs those._

The game loses input when its main thread stalls (#292). We accept that. Every **Script** that drags or clicks reads the result and redoes what did not land. The timing of the shared drag stays as it is, and the backend does not try to find a good moment for a drag.

The game reads the mouse once per drawn frame, so a press and its release, or a release and the next press, that fall into one stall are lost. The stalls are the game's own. Our timing only decides how often one costs a drag, and no timing we tried brought the losses near zero. A redo is therefore needed in any case, and where it exists it already puts the **Board** right: in every measured batch no sushi landed on a wrong **Slot** and nothing **Merged**.

Measured on 2026-12-23, lost drags of Sushi's back-to-back **Swaps**:

|                                          | ms a drag | game open about two days    | 1.3 h after a restart |
| ---------------------------------------- | --------- | --------------------------- | --------------------- |
| today's timing                           | 95        | 7.1 % of 720                | 2.4 % of 864          |
| press and move sent together, longer gap | 116       | 3.1 % of 720                | 1.9 % of 864          |
| long gap                                 | 220       | 2.6 % of 624 (earlier runs) | 2.4 % of 864          |

What a Script has to do, and what is not proven, is in [`docs/game-input.md`](../game-input.md). The full measurements are in [the write-up](../research/drag-timing-292/README.md).

## Considered Options

- **A slower drag for every Script** (longer hold, longer gap, press and move together). Rejected. The best candidate failed the mark set before the run (at most 2 % lost, and at most a third of today's). After the restart none was clearly better than today's timing, and each costs time on every drag.
- **A drag that waits until the game's main thread pauses**, between press and release and before the next press. Not tried, and not built. It fits the cause, but the backend would have to watch another process's thread for every drag. A game that has been open for days may have too few clear pauses, and a stall can still begin after the check, so the redo would stay.
- **Restart the game on a schedule, or when losses rise.** Rejected. One restart went with a third of the losses, but it is not proven that it caused that, and about 2 % stay. A restart interrupts the player's game. #451 restarts only a frozen game.

## Consequences

- A Script that drags without reading the result is a defect, even if it works on a fresh game.
- A single drag goes through the shared `checkedDrag` (#483). Sushi's and Research's loops stay their own, as their reads do more than check the drag.
- A lost drag costs its read time: up to 1.5 s in Sushi (ADR 0037), and one redo round after a batch of Swaps (ADR 0021). Both stay as they are.
- Input that is still lost after the last redo can mean a frozen game. Telling the two apart belongs to #451, not to the Script.
- Look at this again if a Script cannot read its result, or if losses on a fresh game rise well above 2 %. The waiting drag is then the first thing to try.
