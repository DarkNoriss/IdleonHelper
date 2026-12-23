# From a Steam start to the character in play, and what closing a frozen game loses (#454)

Read on 2026-12-23 from the installed game (`app.asar`: `src/main/*.js`, `bundle.js`, `N.js`, `lib/firebase.js`), Steam's logs and settings, and the log of the game's Local save. Times are local (UTC+1). The game was not started, closed or clicked. "Game code" means read in `N.js`, not seen live.

## Answer

- **Closing loses little: at most about the last 30 s before the freeze.** At a start the game keeps its Local save unless the cloud save is at least as new, and the Local save is normally the newer one.
- **A normal close request very probably works on a frozen game.** The morning freeze of 23 December ended by an orderly exit, and the Local save was written in its last second. Try that first, and force only if the process stays.
- **Start:** `steam.exe -applaunch 1476970` or the link `steam://rungameid/1476970`. With Steam running, the game's process was there within 1 to 2 s.
- **"The window is there" is not "the game is ready".** The title is set before the game has loaded.
- **After a cold start no character is picked.** The app must pick one, then press Play.
- **The worst trap is in Steam:** if the account is playing on another PC, Steam asks a question and waits. That happened to 4 of the 10 starts in its log.

## Start through Steam

App id **1476970** (`appmanifest_1476970.acf`). `HKCU\Software\Valve\Steam\SteamExe` holds the path of Steam. Windows opens `steam://` links with `steam.exe -- "<link>"`.

| Way | Good | Bad |
|---|---|---|
| `steam.exe -applaunch 1476970` | one process call, no link handler needed | not in the official documentation read |
| `steam://rungameid/1476970` | Valve's community wiki lists it; same `steam.exe` in the end | needs the link handler |
| `LegendsOfIdleon.exe` directly | the folder has a `steam_appid.txt`, so Steam's API accepts it while Steam runs | not "through Steam": no update and no check first; Steam's API fails when Steam is not running or runs with other rights |

Neither Steam way was tried here. Which one the player's own starts used is not in the log.

| Steam's state | What happens | How we know |
|---|---|---|
| Running, signed in | 1 to 2 s from the first log line to the game's process | 6 starts in `console_log.txt` |
| Not running | Steam starts first, then the game. Once it took 38 s to be ready, and that sign-in was on screen | log of 20 Dec 15:02 for the 38 s; that `-applaunch` waits for it is **expected, not tested** |
| Game update waiting | Steam updates before it starts the game. An update of 169 MB took 5 s | the update is in `content_log.txt`; its place before a start is **expected** |
| **Account in play on another PC** | the start stops at `KickingOtherSession` and waits for an answer; no game process | 4 starts, 20 Dec 03:15 to 03:56 |
| Windows session locked or disconnected | unknown | - |

**The app must not answer Steam's question.** It would end somebody's session elsewhere. No game process after a time limit means: stop, and tell the player.

## Has it started?

1. **A main process:** `LegendsOfIdleon.exe` whose command line has no `--type=`. Three more follow within 2 s (network, renderer, audio). Its start time tells it from the old game.
2. **`HKCU\Software\Valve\Steam\Apps\1476970`, `Running`** is 1 while Steam counts it as running. It was also 1 in the freeze, so it proves nothing about health. After the exit at 14:15:55 Steam let go of the game at 14:15:57: wait for `Running` 0 before the start.
3. **The window**, title `Legends Of Idleon`, belongs to the main process. The page's menu bar sets the title, not the game inside it. The new window opens at 960 x 572; the backend looks the window up again once the old handle is dead (`WindowCapture.GetWindowHandle`).
4. **Ready:** only the picture says so, by the main menu's Play button (`main-menu/play`, already used by `cloudsave.ts`), and the character list with it.

## The screens in order

| # | Screen | Click? | How we know |
|---|---|---|---|
| 1 | Page and game load. The Firebase scripts come from the internet, so no internet, no game | no | `index.html` |
| 2 | Start scene. It loads the Local save and goes to the main menu by itself | no | game code |
| 2b | *No Local save:* the intro, then a sign-in screen. **Stop here** | no | game code |
| 3 | Main menu, connecting. Text at the top right after 4.5, 9, 16 and 25 s; the last is `$_FAILED_TO_CONNECT` | no | game code |
| 4 | Main menu with characters, always page 1, **nobody picked** | character, then Play | game code |
| 5 | Fade, then the character's map | no | game code |
| 6 | Time-away panel, 0.5 s after the map | see below | game code |

**Sign-in needs no click** as long as Firebase remembers it (kept in the profile's IndexedDB). A forgotten sign-in cannot be told from a slow connection except by time: the app stops, a person signs in.

**Play does nothing useful** and opens a small box instead when: the game is too old or in maintenance, nobody is picked, no language was ever chosen, or another check fails. Too old means Steam has an update; the app should not press again and again.

**Never click on the main menu:** the bottom left corner `x 0-80, y 476-540` (two clicks sign out *and wipe the Local save*), an empty character place (makes a new character), and the Discord, patch notes and language buttons beside it. These are the game's own coordinates; a point on a Frame lies about 30 px lower.

### What can cover the game afterwards

| What | When | What to do |
|---|---|---|
| **Time-away panel** | more than 120 s away and something gained, so after nearly every Game restart. Not when the player's auto-claim option is on (`OptLacc[527]` = 1) | must be claimed, it gives the gains. **CLAIM** is at the panel's bottom right; Enter and Space claim too |
| its two square buttons on the left (reroll, splice) | sometimes | **never**: one rolls the gains again, the other turns them into Gene Spirals |
| Paid bundle offer | on a World's first map, by conditions | never click; whether it blocks a Script is unknown |
| Daily gift banner | a gift waits | never click (standing rule) |
| **Lava message** | unknown for a start | its X closes it |
| Patch notes | only by its button | - |

The panel's place depends on the number of gains: it opens at `(370, 80)`, 65 px higher with more than 10 gains, and each gain above 4 (up to 15) moves CLAIM 22 px down. So look for the button, do not use a fixed point.

## Which copy the game loads

At the main menu the game compares `CloudsaveTimer`, the count of its own seconds in play (game code, `_customEvent_LoadAllData`):

- cloud **>=** Local: the cloud save replaces it;
- cloud **<** Local: the Local save stays.

At each cloud write the game stores the cloud copy with the lower number and then saves locally. So on the PC where the account was last played, the Local save wins.

**What is lost:**

| | Written when | Lost |
|---|---|---|
| Local save, asked for | every 30 s in play, and when the window loses focus. The second one works in a frozen game too, because it needs no draw step | up to 30 s, or nothing |
| Local save, on disk | up to 177 s after it was asked for (#452) | nothing more, once the freeze has lasted 3 min: the last save before it is then on disk |
| Cloud save | every 240 game seconds, 5 min or more in real time | counts only if the Local save is gone |

- The heartbeat needs up to 3.5 min to prove the freeze (#452). By then the last Local save is on disk, so **waiting for the proof also makes the close safe**.
- In freeze B the file held the state of the freeze's own second.
- The time of the freeze itself is not lost: it is paid as time away. It counts at the time-away rate, not as play.
- `CLOUD_WRITE_INTERVAL_MS` (5 min) is right for the cloud save the *app* reads, but not a measure of what the *game* loses.

## Closing a frozen game

**Normal close (`WM_CLOSE`).** The main process owns the window and is not the part that freezes. The window's X does the same. The game has no handler that could refuse it, and no save of its own on closing (game code). Electron then quits by `app.exit(0)`.

Evidence from freeze A, closed on 23 December at 14:15:55 after 3 h 20 min frozen:
- all four processes ended with exit code 0;
- Steam's overlay logged its orderly unload, which a killed process does not do;
- the Local save's log shows a full save written at 14:15:55.202, the last thing in it.

**Not known:** how it was closed (X, Alt+F4 or Steam's Stop), and whether a *posted* `WM_CLOSE` does the same.

**Forced close (`TerminateProcess` on the main process).** Works on anything, but Chromium cannot write what it holds back.
- Lost: saves asked for but not yet on disk, up to 177 s of them. After 3 min of freeze there are none, except one from a focus loss just before.
- Damage: a half-written last record is skipped when the file is next opened, so the save before it counts (LevelDB's log format, inferred).
- Worst case: if Chromium cannot open the file at all, it **deletes it and starts empty** (Chromium 87, `DeleteAndRecreateDatabase`). The game then shows screen 2b, and after the sign-in the cloud save counts. Unlikely; never seen here.
- End the child processes as well if they outlive the main one.

**So:** `WM_CLOSE`, wait about 10 s (a proposal, not measured) for every process to end, then force, wait for Steam's `Running` 0, start.

## For the capture of a cold start

1. A posted `WM_CLOSE`: does the game end, in how many seconds, and is the Local save written in that second?
2. `-applaunch`: does it start the game with no question, and with the session disconnected?
3. Seconds from the start to: process, window title, Play button, character list, map, time-away panel.
4. Frames of screens 1 to 6, the time-away panel with its CLAIM button, and whatever covers the map after it.
5. Is the list on page 1 with nobody picked?

## Sources

- Game: `app.asar`, build 27539087. In `N.js`: `SceneEvents_19` (start), `SceneEvents_10` (main menu: `_event_ServerReached`, `_event_swappages`, `_event_PLAY`, `_customEvent_LoadAllData`), `ActorEvents_203` (time-away panel), `_customBlock_AFKgains`, `EveryScene._event_Focus` (save on focus loss).
- Steam: `logs/console_log.txt`, `gameprocess_log.txt`, `content_log.txt`, `gameoverlay_renderer.previous.txt`; registry as named above.
- Local save: `Local Storage/leveldb/LOG` and `LOG.old`.
- [Steamworks: steam_api](https://partner.steamgames.com/doc/api/steam_api) (`SteamAPI_Init`, `steam_appid.txt`); [Steam browser protocol](https://developer.valvesoftware.com/wiki/Steam_browser_protocol) (community wiki, seen only as a search extract).
- [Chromium 87 `local_storage_impl.cc`](https://raw.githubusercontent.com/chromium/chromium/87.0.4280.141/components/services/storage/dom_storage/local_storage_impl.cc): pending writes are committed at an orderly shutdown; a file that cannot be opened is recreated.
- [Electron `win.close()`](https://www.electronjs.org/docs/latest/api/browser-window); [`TerminateProcess`](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-terminateprocess).
