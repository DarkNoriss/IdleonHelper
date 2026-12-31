# Frames come from PrintWindow, and a locked session no longer stops Auto

The backend takes every **Frame** with `PrintWindow(hwnd, hdc, PW_CLIENTONLY | PW_RENDERFULLCONTENT)`. It no longer uses Windows.Graphics.Capture (WGC). With PrintWindow the game paints the Frame itself when asked. WGC can only copy what the compositor last composed. While the Windows session is locked or its RDP client is disconnected, the compositor composes nothing for the user's desktop. WGC then hands back an old image on a locked console (Frozen Frames, #243) and nothing at all in a disconnected RDP session. Measured on the server (#226): PrintWindow stayed fresh in a disconnected, locked session. A posted click showed on the next Frame, with no focus and no cursor.

A locked or disconnected session is therefore no longer a reason to stop. ADR 0012 ended every Cycle whose session check read locked. That check is dropped: `Session.IsLocked()` reads true whenever the RDP client is closed, so Auto would never play on the server. **Frozen Frames** stay, as the safety net they already were: a timed-out Board wait whose Frame is byte-identical to the one before it, while a newer Save shows that the game took the input. Their 1-to-10-minute back-off from ADR 0012 is unchanged.

## Considered Options

- **WGC while the session is watched, PrintWindow while it is locked or disconnected.** Rejected. PrintWindow is not slower while watched (about 23 ms a Frame against about 40 ms for WGC). Two capture paths would only add a switch to keep right.
- **Keep WGC, and keep the server's session on its console (`tscon <id> /dest:console`) instead of disconnecting.** Rejected. It needs admin rights and a step at every disconnect. It leaves the desktop unlocked on the console, and it does nothing for the player who locks their own PC.
- **Keep WGC and only detect staleness (a Frame's `SystemRelativeTime`).** Rejected. It detects Frozen Frames better, but Auto still pauses whenever nobody watches.

## Consequences

- A Frame costs about 270 ms while nobody watches the session. Board waits are bounded in time, not in Frames, so they poll less often then. Wind chain waits follow the game's timing (80 ms a lift) and are checked afterwards, so they need no Frame per lift. Live pass 4 (#244) checks a Burst on these Frames.
- PrintWindow is synchronous: the game answers it on its own UI thread, and the call blocks its caller until the paint is done. Backend ops that do not need a Frame must not queue behind it.
- A PrintWindow that fails, or returns an all-black Frame, is an error, as a WGC timeout is today. There is no fallback to WGC: the WGC code goes.
- The `sessionLocked` op and `Session.IsLocked()` may stay for the log, telling a locked console from a disconnected RDP session (`WTSConnectState`). They no longer end a Cycle.
- Not yet seen live: a locked console with a monitor, the display powered off, and a minimized Game window. A Frozen Frame there is caught by the safety net above.
- Before every Frame and every input the window must be 960x572 (`GameWindow.Fitted`); on a scaled display its size follows from the title bar, and a Frame is made from it (ADR 0123). A maximized window takes no other size, so it is restored first, without activating it, and it stays restored afterwards. When the size does not hold, or the window is minimized, the op is an error and nothing is seen or sent: a point made for another size would land on something else. Seen live on 2026-12-28: a maximized game gave Frames of 3440x1400. With the fix, the same day: from maximized, a Frame came at 960x572 in 0.5 s, and a click sent first opened Items in the right place, in 0.6 s.
- Amends ADR 0012 (Frozen Frames are no longer tied to the session lock).
