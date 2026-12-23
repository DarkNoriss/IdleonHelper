# What stopped in the freezes of 23 December, and which signs the app can read (#452)

Read on 2026-12-23, 19:04 to 19:10, **while the game was still frozen**. Only files, logs and process counters were read: no Frame, no input, nothing started or closed. Times are local (UTC+1).

## Answer

- **There were two freezes that day**, and in both the game's own loop stopped while the browser around it (Electron) lived on. That is why Windows calls it responding.
- **Best proof that the game stopped: the heartbeat in the Local save.** The game loop writes the PC's clock into `MinimizeTime` every 0.25 s. In the frozen game's Local save it stands at 18:53:17, and the first drag the game did not take was sent at about that time.
- **Best first sign: byte-identical Frames, also after input.** It is quick, but a still screen can look the same (#453).
- **The Local save's file time is not a sign of life.** The frozen game wrote the file four more times. Only the heartbeat inside counts.
- **Remote desktop is close to both freezes, but does not explain them alone.** Cause not proven.

## The two freezes

| | A, morning | B, evening |
|---|---|---|
| Game open since | 21 Dec 12:12 | 23 Dec 14:16 |
| Last remote desktop event before it | disconnect 10:40:39 | reconnect 18:52:48 |
| Loop stopped | about 10:54:40 to 10:55:40 (inferred, see below) | 18:53:17 (measured) |
| Distance | about 14 to 15 min after | 29 s after |
| Ended | restart at 14:15:57 | still frozen at 19:09 |
| Came back by itself | no, in 3 h 20 min, with two reconnects and a `tscon` to the console | no, in 16 min |

Not every such event freezes the game. It ran on through the disconnects of 03:32 and 14:17 and the reconnect of 10:21. The System log has no display-driver reset or crash around either freeze.

**How B's moment is known.** Three independent sources agree:
- `MinimizeTime` in the Local save is 18:53:17.35.
- The Script's log (`23129d15`): step 34 of 47 of its park still landed; step 35 was not taken, sent twice, given up at 18:53:24.
- The Board in the Local save equals the frozen screen on every Slot where the app's older Save differed from it.

**How A's moment is inferred.** The game asks for a Local save every 30 s, and Chromium writes it to disk at most every 177 s. The last regular write was at 10:55:10 and the one due at 10:58:07 never came, so nothing was asked for after 10:55:10. A session's check found Frames from 13:03 to 13:14 UTC byte-identical to one from before 12:15 UTC, and all 808 cloud keys unchanged over an hour (its report, not measured again here).

## Why Windows sees nothing

From the installed game (`app.asar`: `src/main/index.js`, `config.js`, `N.js`) and the process list:

- Electron 11.5.0, Chrome 87. Four processes: main, renderer, network, audio.
- **Main process**: owns the window and answers Windows. It also does the GPU work, because the game starts Electron with `--in-process-gpu`; there is no separate GPU process.
- **Renderer process**: runs the game's code (`N.js`).
- The whole game, its clock, input handling and saves, runs inside the **draw step** (`onRender` -> `enterFrame` -> Stencyl's `onUpdate`). The page's frame timer keeps ticking even if that step no longer runs.
- So window messages are answered and mouse events reach the page, but nothing acts on them. `IsHungAppWindow` said false during the freeze.

Two ways in the code to stop only the draw step. Both fit; **neither is proven**:
1. The graphics context is lost. The game then sets its context to null and skips the draw step until Chromium gives it back.
2. An error escapes from the draw step. Its `__rendering` flag then stays true and every later draw step returns at once.

## The signs

| Sign | In a freeze | Cost | Verdict |
|---|---|---|---|
| Byte-identical Frames (`SlotsRead.frame`) | A: measured, over 10 min and against an older Frame. B: not hashed, but the Board, bucks and fuel read the same 5 min apart, after 40 drags | one Frame: about 23 ms watched, 270 ms unwatched (ADR 0016) | **first sign**; limit from #453 |
| PrintWindow fails, blocks or is black | no: normal reads at 18:58 and 19:03, several within 0.4 s | none | not a sign |
| No answer to input | yes: B took none of 40 drags at 18:58 and again at 19:03 | the input plus a Frame | supports the first sign; one lost drag means nothing (#292) |
| No answer to `hover(point)` | not tried; by the code it cannot change the Frame | one post and a Frame | expected to work, needs a check |
| Windows' hang check | no: reads responding | none | not a sign |
| Local save **file** no longer written | not reliable: B wrote it at 18:55, 18:58, 19:01 and 19:04, then stopped. Losing window focus also saves, and that needs no loop | none | not a sign |
| **`MinimizeTime` inside the Local save** | stands still | about 77 ms a read (#224), so in a worker (ADR 0014) | **the proof**; slow, up to about 3.5 min |
| Cloud Save stops coming | yes in both | none, already received | supports; slower: the game writes it every 240 game-seconds, 5 min or more in real time |
| Renderer CPU | about 18 % of a core, 73 % on average before | none | supports only: a healthy game on a quiet screen was not measured |

**How old may the heartbeat be?** Healthy and in play: at most about 30 s (the game's save) + 177 s (Chromium's write), so about 3.5 min. The 177 s is Chromium's limit of 100 MiB an hour for a 5.15 MB save; it grows with the save. The heartbeat is not written, or not saved, on the main menu, in the tutorial, in dungeons and on map 72. After a start the file still holds the last session's heartbeat, so compare it with the process's start time.

## Telling the three states apart

| | Frames | Heartbeat | Ends by itself |
|---|---|---|---|
| **Frozen game** | identical | stands still | no |
| **Frozen Frame** | identical | moves on | yes, when the picture comes back |
| **Long stall** | identical | late by the stall's length | yes |

- A Frozen Frame needs only one Local save with a heartbeat **newer than the first identical Frame**. That is also a better test than today's `saveShowsAction`, which needs a Slot to have changed.
- A stall and a freeze look the same at first; only time separates them. The stalls measured in #292 are fractions of a second. The longest possible one is unknown.

## For the other tickets

- **When does the app call the game frozen?** Suggested: identical Frames after input raise the suspicion; a heartbeat older than the first identical Frame, with at least 3.5 min passed, proves it.
- **What does a forced close lose?** In B the disk already held the state of the freeze's very second, because a focus loss saved it. Whether closing always finds it so is open.

## Read-only checks for the next freeze

1. Hash two Frames 10 s apart, `hover` once, hash again.
2. Read `MinimizeTime` (`frozen-game-452/snap.ts`), then again 4 min later.
3. Renderer CPU over 10 s, and the same on a healthy, quiet screen.
4. Remote desktop events in the hour before (log `TerminalServices-LocalSessionManager/Operational`).

Not found: what exactly stopped the draw step, and whether a freeze can come with no remote desktop event near it.

`snap.ts` needs `haxe.ts` and `leveldb.ts` from `prototypes/local-save-224/` on `research/local-save-224`. It prints clocks and key names and never opens the game's `LOCK`.
