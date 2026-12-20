# Can the Game window be captured while the Windows screen is locked? (#226)

Research for [#226](https://github.com/DarkNoriss/IdleonHelper/issues/226), on the map
[#205](https://github.com/DarkNoriss/IdleonHelper/issues/205). Measured on 2026-12-20 on the
server that runs the game. The game is Electron (Chromium), `LegendsOfIdleon.exe`, at
960 x 572. The probe is `prototypes/capture-locked-226/`; it compiles the backend's own
`WindowCapture.cs` and `Session.cs`.

## Answer

**`PrintWindow(hwnd, hdc, PW_CLIENTONLY | PW_RENDERFULLCONTENT)` gives fresh Frames while
the session is disconnected and locked. Windows.Graphics.Capture (WGC), what the backend uses
today, gives no Frame at all in that state.** Posted input still reaches the game, and the
next PrintWindow Frame shows its effect. No focus and no cursor are needed. Each Frame takes
about 270 ms, against about 23 ms in a session someone is watching.

## What was measured

The probe takes one WGC Frame and one PrintWindow Frame per tick. It logs a hash of each, how
many pixels changed since the last PrintWindow Frame (more than 16 levels of grey), the
backend's `Session.IsLocked()`, and the session's `WTSConnectState`.

| Session state | WGC (`WindowCapture`) | PrintWindow, `PW_CLIENTONLY \| PW_RENDERFULLCONTENT` |
| --- | --- | --- |
| RDP connected, unlocked | fresh, 25-49 ms (first call 340-476 ms) | fresh, 20-36 ms, same image as WGC |
| RDP disconnected (`IsLocked()` true, input desktop is not `Default`) | **no Frame**: `TimeoutException` after the backend's 2 s timeout, every call | **fresh**: 12,400-21,300 px change between Frames 4 s apart (fish and NPCs move), 135-297 ms |
| RDP disconnected, then `LockWorkStation()` | no Frame | fresh, same as above |
| Disconnected, posted click on the game's Hide button (client 30,481, as `MouseSimulator` posts it) | - | the next Frame shows the panel hidden ("Show"); a click on (22,500) brought it back, and the next Frame shows that too |

The RDP client disconnected on its own during a probe run, at t = 4.8 s. Every later run
happened in that disconnected session.

## Why (sources)

- PrintWindow is synchronous, and **the window's owner renders the image** in answer to it
  (WM_PRINT). It does not copy what DWM last composed
  ([PrintWindow, Microsoft Learn](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-printwindow)).
  That is why it is fresh when nothing is being composed, and why it is slower: Chromium
  paints the Frame on demand. `PW_RENDERFULLCONTENT` (0x2) is not on that page. It is the
  flag that makes PrintWindow work on DirectComposition / GPU windows such as Chromium's.
  Without it the Frame is black.
- WGC captures what the compositor makes of the window. While the session is disconnected
  or locked the user's desktop is not composed. On a locked console (the supervisor's PC,
  #222, #223) WGC handed back the last composed image (Frozen Frames). In a disconnected RDP
  session (this server) it hands back nothing, so the frame pool never fires.
- Chromium's native occlusion tracker marks every non-minimized window OCCLUDED on
  `WTS_SESSION_LOCK` and while the display is off (`OnSessionChange`, `OnDisplayStateChanged`
  and `UpdateOcclusionState` in
  [`ui/aura/native_window_occlusion_tracker_win.cc`](https://source.chromium.org/chromium/chromium/src/+/main:ui/aura/native_window_occlusion_tracker_win.cc)).
  The feature `CalculateNativeWinOcclusion` gates it
  ([`ui/aura/window_tree_host.cc`](https://source.chromium.org/chromium/chromium/src/+/main:ui/aura/window_tree_host.cc)).
  Being occluded stops Chromium's own compositor from producing Frames. PrintWindow got
  fresh Frames all the same. `guess`: the WM_PRINT path paints on demand whatever the
  occlusion state, or this Electron build leaves the feature off. Either way, the
  measurement is what counts.

## The candidates, priced

| Candidate | Fresh while locked / disconnected | Needs | Costs |
| --- | --- | --- | --- |
| **PrintWindow + `PW_RENDERFULLCONTENT`** | **yes** (measured, disconnected + locked) | `user32` only; no focus, no cursor, background only; window not minimized (not tested minimized) | ~270 ms a Frame unwatched, ~23 ms watched; synchronous, so it runs off the dispatcher thread |
| WGC + `SystemRelativeTime` freshness check | no: it can only detect staleness. Disconnected, no Frame arrives to timestamp | what the backend has | detection only; Auto still pauses |
| Screen off by power settings instead of lock | not tested: a disconnected RDP session has no display to power off. Chromium marks windows occluded while the display is off, the same as on lock | a console session with a monitor | the PC stays unlocked |
| Keep the RDP session on the console (`tscon <id> /dest:console`) instead of disconnecting | not tested: it keeps composition alive, so WGC stays fresh | admin rights; leaves the session unlocked on the console | the server's console shows the desktop |

## Telling that the session is locked

The backend already has the check: `Session.IsLocked()` (`backend/Utils/Session.cs`, #243)
asks for the input desktop's name. The answer is `Winlogon` (or the call is refused) instead
of `Default`. It also reads **true in a disconnected RDP session**. Today Auto treats that as
Frozen Frames (`checkSession` in `src/bun/scripts/world7/sushi-station/frozen.ts`) and never
plays a Cycle while the RDP client is closed. `WTSQuerySessionInformation(WTSConnectState)`
tells a disconnected session from a locked console (`Disconnected` against `Active`).
`WTSRegisterSessionNotification` would push `WTS_SESSION_LOCK` and `WTS_REMOTE_DISCONNECT`,
but it needs a window to receive them, and polling is cheap.

## Not tested

- A locked console session with a monitor (the supervisor's own PC), and the display
  powered off. PrintWindow is expected to behave the same, because the owner paints
  (`guess`).
- A minimized Game window.
- Whether WGC comes back by itself when the RDP client reconnects.
- A Board read and a Wind chain wait on PrintWindow Frames: the 270 ms a Frame against the
  80 ms a lift.
