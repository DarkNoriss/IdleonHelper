# How long a running game shows byte-identical Frames (#453)

Read on 2026-12-23 from Recordings, logs and the installed game's code. The live game was not touched.

## Answer

- **Longest measured in a running game: 0.53 s.** In a Frozen game the same Script saw 67 identical Frames over 19 s, across 10 inputs.
- **Every screen in the Recordings keeps moving.** No two consecutive Frames taken more than 0.6 s apart were identical (718 pairs, nearly all on the Sushi Station and Research screens and on maps).
- **A stall also gives identical Frames.** The longest stall measured is 1.02 s.
- **Identical Frames for 10 s are a safe reason for suspicion** on the screens measured: about 10 times the longest stall. They are not proof: other panels, the main menu, loading and the start have not been measured.
- **`hover(point)` does not reliably change a Frame**, so a check should not depend on it. It is not needed either: a running game's Frame changes by itself.

## Measured

Source: every Recording of the dev app, 20 to 23 December: 5,343 Frames, one PNG per look. The PNGs come from one encoder, so equal files were taken as equal Frames. Times are the files' write times. Scripts: `identical-frames-453/runs.py` (runs) and `diff.ts` (changed pixels).

Pairs of consecutive Frames, without the Recording of the frozen game (13:15 on 23 December, inside freeze A of #452):

| Time between the two | Pairs | Identical |
|---|---|---|
| up to 0.1 s | 1,366 | 4 |
| 0.1 to 0.3 s | 2,521 | 5 |
| 0.3 to 0.5 s | 248 | 1 |
| 0.5 to 1 s | 597 | 1 (0.53 s) |
| 1 to 2 s | 150 | 0 |
| over 2 s | 316 | 0 |

The longest runs:

| Length | Frames | Screen |
|---|---|---|
| 0.53 s | 2 | Sushi Station, 20 Dec 20:24 |
| 0.51 s | 3 | Sushi Station in a Burst, 20 Dec 20:55 |
| 0.32 s | 3 | Daily gift page, 20 Dec 20:49 |
| 0.27 s | 2 | Research panel, 23 Dec 06:14 |
| 0.26 s | 2 | Research panel, 23 Dec 15:59 |
| 0.25 s | 2 | World map, 23 Dec 15:14 |

- **These look like stalls, not still screens**: on each of these screens the Frames just before and after do change.
- **Session state:** remote desktop was disconnected for the runs of 15:14 and 15:59 (#292). For the others it was not recorded.
- **Limit of the source:** a wait looks at many Frames and saves only its last, and a `readSlots` hash is kept only with a saved Frame. A longer run between two saved Frames can be missed only if the Frame changed again before the next one was saved.

**How much still moves.** Between Frames 0.6 to 1.5 s apart (403 pairs) at least 634 pixels changed. The quietest screen is the Research panel. It hides most of the map; what moves is the map at its edges and the "current research" line at the bottom right. The Sushi Station has its row of fires.

**Stalls.** The main-thread samples of #292 (three sittings) have longest unbroken busy stretches of 1,019, 913 and 963 ms. A stretch over 0.5 s came about every 25 to 50 s. The game was in play at the Sushi Station; a map load or a start was not sampled.

## From the game's code

From `N.js` and `src/main/index.js` in the installed `app.asar`.

- **It does not pause when hidden, unfocused or minimized.** The window is made with `backgroundThrottling: false`, renderer backgrounding is switched off, and `incrementCapturerCount()` carries the comment "so that the game can run fine when minimized". Losing focus only tells the game's scripts. Whether PrintWindow gives a true Frame of a minimized window is not tested (ADR 0016).
- **It draws only when something changed** (`__renderDirty`), so a screen with nothing moving would give identical Frames for as long as it stays.
- **The frame loop is one thread.** While it is busy, the picture stands.

| Screen | Stands still? | How we know |
|---|---|---|
| Sushi Station, no input | no | measured |
| Research panel | no, but few pixels move | measured |
| Daily gift page | no: about 14 s of it, a Frame every 0.15 s, longest identical 0.32 s | measured |
| World map | no, as far as seen: about 1 s of it, longest identical 0.25 s | measured, short |
| A map, no panel | no: fish and NPCs move, 12,400 to 21,300 pixels in 4 s | measured (#226, one map) |
| Lava message | probably not: it covers the top only, the rest goes on | `guess` |
| Other panels that hide most of the map (Codex, Talents, Items) | unknown | not measured |
| Main menu, characters listed | probably not: the god over each character bobs, a step every 20 ms. Without a character that has a god on the page, unknown | game code |
| Main menu, still connecting | unknown; the text changes after 4.5, 9, 16 and 25 s | game code |
| Map change | the fade moves; then the new map loads in one go and the picture stands. How long is unknown | game code |
| Start of the game, before the first scene | unknown | - |

## Does `hover` change the Frame?

- **The mouse pointer is not on a Frame**: the game uses the system's pointer, and Windows draws that.
- **In play** a hover changes the picture only over something that reacts to it, and not every time: over a placed Observation one move alone opened its line 2 times in 24. With a move one pixel beside it first it was 72 of 72, each after a click (`lens-player.ts`). A check can hardly click first: that is real input.
- **On the main menu** the character pick, arrows, Play and log-out all act on the mouse **release**. No reaction to a hover was found there.
- On a moving screen a changed Frame says the game runs, not that the hover was taken. So `hover` adds nothing to two Frames some seconds apart.

## For "When does the app call the game frozen?"

- Suspicion: Frames identical for 10 s, checked with at least three Frames, only with a character in play.
- Do not use it during a map change, at the start or on the main menu until those are measured. They need their own time limits.
- Proof stays the heartbeat in the Local save (#452). It works only with a character in play. On an unmeasured still panel it is what prevents a false alarm.

## Left for a live check

All read-only: Frames only, no input. For [the capture of a cold start](https://github.com/DarkNoriss/IdleonHelper/issues/458).

1. Start to character in play, a Frame about every second: the longest run of identical Frames on each screen, above all the start, the connecting screen and the load after Play.
2. Main menu for 60 s, a Frame every second: does anything move, on each page of characters?
3. If somebody opens them: Codex, Talents, Items and the Lava message, 30 s each.
4. One map change: how long the picture stands.
5. A minimized window: does PrintWindow answer, and does the Frame change?
