# The Game restart

"restart a frozen game", at the right of the Queue dock's header, lets the app close the game on the real account and start it again.

**Do not turn it on without the supervisor's word for that one time.** One yes covers one restart, not the next one. Do not look for another way to it either: the dev command server has none on purpose.

- It is off after each start of the app and is not kept (#482). Leave it off and run the Queue as usual: a frozen game then ends in a Blocked Queue, and nothing is closed.
- "try now" in the dock goes on with a restart that waits. The same rule holds for it, and the dev command server does not have it either.
- The dock says why the Queue is blocked. Tell the supervisor, and leave the game as it is: a Frozen game is what the first restart needs.
- If a restart is under way, `/status` lists it as `game-restart` and `POST /cancel/<itemId>` ends it. A close that has begun is finished first.
- What a restart measured is in its own transcript, `logs/runs/<itemId>.jsonl`, in the lines that begin with `game restart:`. Its Kept Frames are beside it in `<itemId>-frames`. **They show character names**: they stay on this PC, never in the repo, an issue or a comment.
