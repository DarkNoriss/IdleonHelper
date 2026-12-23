# Why the game loses drags (#292)

Logs, the game's code and live runs, 2026-12-23. What to do about it is in [`docs/game-input.md`](../../game-input.md), the decision in [ADR 0070](../../adr/0070-a-lost-drag-is-read-back-and-sent-again.md).

The raw logs, the test Script and the analysis scripts are on branch [`research/drag-timing-292`](https://github.com/DarkNoriss/IdleonHelper/tree/research/drag-timing-292/docs/research/drag-timing-292), not on main. The step-by-step reports are comments on #292.

## Answer

The game's main thread stalls. The game reads the mouse once per drawn frame, so messages that arrive in one stall fall together and a drag is lost. Our timing only decides how often a stall costs one. The stalls were fewer after the game was restarted; that the hours it had been open caused them is likely, not proven.

## What the game does with a drag

From the installed build (`N.js`: `fa.onMouseDown`, `fa.onMouseUp`, `Engine.update`). Mouse events set flags and a position. The next frame handles the press before the release.

- **A. Press and release in one frame.** Both are read at the end point: the target is picked up and dropped on itself. One drag lost.
- **B. A release and the next press in one frame.** The press replaces the sushi being held, and the release drops that one on its own Slot. Two consecutive drags lost.

A move in the same frame as the press is harmless, and the release carries its own position.

## The Sushi soaks

|         | Wind-chain drags resent (one at a time) | Swaps redone (back to back) |
| ------- | --------------------------------------- | --------------------------- |
| soak 12 | 7 of 800 (0.9 %)                        | 27 of 657 (4.1 %)           |
| soak 13 | 5 of 454 (1.1 %)                        | 11 of 336 (3.3 %)           |
| soak 14 | 21 of 763 (2.8 %)                       | 41 of 510 (8.0 %)           |

Only A can hit a drag that is sent alone; A and B can hit a batch. Distance, direction, Slots, lift count and time since the drag before did not separate the lost chain drags of soak 14 from the others. Its 849 Cook clicks had no miss.

## The live runs

Batches of 12 Swaps on 12 separate pairs of unequal Tiers: nothing can Merge, and one read shows which drags were lost. Each batch is sent twice, which restores the Board. The conditions took turns. No sushi landed on a wrong Slot and nothing Merged.

| Condition                                     | press to release / gap | ms a drag | runs 1 + 3                    | sitting 1         | sitting 2         |
| --------------------------------------------- | ---------------------- | --------- | ----------------------------- | ----------------- | ----------------- |
| today's timing                                | 61 / 31 ms             | 95        | 49 of 624 (7.9 %)             | 51 of 720 (7.1 %) | 21 of 864 (2.4 %) |
| long hold                                     | 155 / 31 ms            | 191       | 39 of 624 (6.3 %)             |                   |                   |
| long gap                                      | 61 / about 155 ms      | 220       | 16 of 624 (2.6 %)             |                   | 21 of 864 (2.4 %) |
| press and move together                       | 61 / about 55 ms       | 116       | 2 of 312 (0.6 %), run 1 only  | 22 of 720 (3.1 %) | 16 of 864 (1.9 %) |
| today's timing with about 5 captures a second | 61 / 31 ms             | 104       | 19 of 312 (6.1 %), run 1 only |                   |                   |
| one drag per read                             | 63 ms / a read         | 254       | 5 of 312 (1.6 %), run 1 only  |                   |                   |

In runs 1 and 3 and sitting 1 the game had been open since 21 December. Sitting 2 came about 1.3 h after a restart. Run 2 is left out: its probe captured the window without pause, and the CPU reached 95 % from a source that was not found.

**Pass mark, set before sitting 1**, for "press and move together": at most 2 % lost, at most a third of today's losses, p < 0.05 over the rounds, at most 125 ms a drag, no wrong Slot and no Merge, in both sittings. It failed the first two in sitting 1 (3.06 %, and 43 % of today's). In sitting 2 today's timing lost under 3 %, so by the rule set beforehand that sitting shows nothing either way. Against today's timing in sitting 2: p = 0.37 for press and move together, 0.54 for the long gap.

## The game's main thread

Sampled every 2.5 ms during the runs.

|                            | sitting 1     | sitting 2     |
| -------------------------- | ------------- | ------------- |
| busy                       | 78 %          | 74 %          |
| busy stretches over 62 ms  | 2.75 a second | 0.71 a second |
| busy stretches over 300 ms | 0.16 a second | 0.04 a second |
| longest stretch            | about 1 s     | about 1 s     |
| CPU of the PC, median      | 20 %          | 18 %          |

- **Sitting 2:** all 58 lost drags overlapped a busy stretch over 62 ms, against 15 to 28 % of the drags that landed. In 55 of the 58, one stretch held both messages of A or B.
- **Sitting 1** could not show this, because its stretches ran into each other. Of its 73 lost drags, 27 overlapped a stretch over 300 ms, about 2 to 3 times as often as the drags that landed.

## Not proven, not known

- **That the hours the game is open cause the stalls.** Today's timing lost a third as much after the restart (p = 0.02), but it is one restart, and display scaling and the backend build changed too.
- What the game is busy with during a stall.
- Whether a watched Windows session differs: in both sittings it was a disconnected remote session.
- How often other Scripts lose input. Only Sushi's timing was measured.
- **Not tried:** a drag that waits for a pause in the game's main thread.
