# The game's screens from a cold start to the character in play (#458)

Captured live on 2026-12-23, 22:48 to 23:00 (UTC+1), with the supervisor's go-ahead for one close and one start by the agent. The game had been frozen since 18:53:17. The Windows session was **disconnected** until 22:57:50, when somebody reconnected.

## Answer

- **A normal close did not end the frozen game.** The window went after 1.0 s, but the main process hung, using about 1.1 cores, for over 4 min. It had to be forced.
- **`steam.exe -applaunch 1476970` works with the session disconnected**, with no question. Process after 0.8 s, window after 1.3 s.
- **Started in a disconnected session, the game painted nothing**: only all-black Frames for 2 min 16 s. **One resize of the window brought the picture at once.** The backend does not do this by itself, because the new window already has the right size.
- **The way in fits today's code**: every main-menu Target and fixed point in `cloudsave-constants.ts` matched exactly.
- From Play to the map took 5.7 s. **No time-away panel came**, although the character was away 4 h.

## The frozen game, before closing

| Check                                                          | Result                                     |
| -------------------------------------------------------------- | ------------------------------------------ |
| Three Frames over 16 s                                         | byte-identical                             |
| `hover` on MENU, then on the Board, Frames 0 to 2 s after each | byte-identical to the first                |
| Heartbeat (`MinimizeTime`)                                     | 18:53:17, 3 h 55 min old                   |
| CPU over 10 s                                                  | renderer 41 % of a core, main process 68 % |

So `hover` changes nothing in a frozen game. That alone proves nothing: #453 found it no reliable check in a healthy one.

CPU is **not a sign**. This frozen game used more than the healthy one did later (renderer 3 to 27 % of a core, but in a connected session; the new game used about 36 to 41 % while disconnected and black).

## Closing

| Time after `WM_CLOSE` |                                                                 |
| --------------------- | --------------------------------------------------------------- |
| 1.0 s                 | window gone                                                     |
| 1.1 s                 | network process gone                                            |
| 60 s                  | main, renderer and audio still there, Steam's `Running` still 1 |
| 4 min 16 s            | the same; main process forced (`TerminateProcess`)              |

| Time after the force |                                       |
| -------------------- | ------------------------------------- |
| at once              | main process gone                     |
| 0.9 s                | renderer and audio gone by themselves |
| 3.3 s                | Steam's `Running` 0                   |

- The close wrote **no** Local save. The file already held the freeze's own second, and the game later opened it without damage.
- **"The window is gone" does not mean "the game is closed".** Watch the processes.
- #454 inferred from the morning freeze that a normal close very probably works. Here it did not. Why the two differ is not known.

## Starting

Seconds after `steam.exe -applaunch 1476970`:

| s                  |                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------- |
| 0.8                | main process                                                                            |
| 1.3                | window with its title, 960 x 572 at (480, 230), 96 DPI                                  |
| 1.4 to about 137.9 | every Frame all black; the backend answers `PrintWindow returned an all-black Frame`    |
| 137.9              | window resized to 1000 x 620; the first good Frame within 0.2 s. Then back to 960 x 572 |

- The first good Frame already showed the finished main menu. **How long loading and connecting take is therefore not measured**, and those screens were not seen.
- Not known: whether a resize right after the window appears works too, and whether a start in a _connected_ session needs it.
- The old window ran at a scale factor of 2.5, the new one at 1. The Frame has the same size and layout in both.

## Main menu to the map

| Time                          |                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| before any click              | page 1, six characters, **nobody picked** (no panel at the top right)                      |
| click on place 3 `(320, 459)` | the panel at the top right shows name, level and class                                     |
| click on Play `(910, 423)`    |                                                                                            |
| +0.4 s                        | fade out                                                                                   |
| +0.7 to 5.2 s                 | black, except the window's title bar. Longest run of identical Frames 0.8 s                |
| +5.7 s                        | map, character in play                                                                     |
| about +6 to 8 s               | text over the character ("4HR PROGRESS FOR SAILING", "4HR OF NOTHING AFK"), goes by itself |
| +7.6 s                        | daily gift banner, bottom left                                                             |

- **The panel at the top right names the picked character before Play.** That is a check #455 did not have.
- The menu also shows how long each character was away: 4 h for the active one, 208 days for the others.
- Targets on the live menu: `main-menu/play`, `page_back`, `page_next` and all six `player_feet` scored 1.0 with the HSV matchers of `cloudsave.ts`. Without a matcher they do not match.
- The loading screen is not all black, because of the title bar, so the backend accepts it as a Frame.
- **No time-away panel**: the character's AFK target was "Nothing", so probably there was nothing to gain. **The CLAIM button is still not seen.**

## In play again

- Same character (index 2), same map (300), AUTO off as before. The open Sushi Station panel was closed by the restart.
- **The first Local save with the new heartbeat was there within 67 s of Play**, much sooner than the 3.5 min limit. It names the same character.
- Longest run of identical Frames in play: 0.27 s in 309 Frames.
- A Frame took about 110 ms disconnected and about 40 ms connected.

## The reconnect at 22:57:50

- The game went on: Frames still changed and the heartbeat still moved more than 2 min later.
- From 4 to 9 s after it, **Steam's overlay notice covered the bottom right corner** (TALENTS to MENU). It is in the Frames too.
- At 22:57:58 the daily gift was opened and claimed. The app had sent two clicks in all, both on the main menu; this was input from the reconnected session.

## Left open

1. Loading and connecting screens, and their length: resize as soon as the window is there.
2. The time-away panel and its CLAIM button: needs a character with an AFK target.
3. A start in a connected session: is it black too?
4. **Does a resize wake a frozen game?** Not tried, and only thought of after the close. It costs nothing, so try it first at the next freeze.
5. That a second click on the picked character presses Play (#455): not tried.

## Where it is

Frames, logs and a copy of the Local save from before the close: `%LOCALAPPDATA%\com.idleon.helper\dev-corpus\2026-12-23-cold-start\` on the server. They show player names, so they are not in the repo.

Scripts in `cold-start-458/`: `win.ts` (window and processes), `g.ts` (Probes), `close.ts`, `force.ts` (fixed to that day's process), `start.ts` (start and capture), `nudge.ts` (the resize). **`close.ts`, `force.ts` and `start.ts` close or start the real game.**
