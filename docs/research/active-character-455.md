# Which character was in play, and where it stands on the main menu (#455)

Read on 2026-12-23 from the installed game (`app.asar`: `N.js`, `lib/firebase.js`, build 27539087), this PC's Local save (three distinct states: 20 December and the freeze of 23 December), the Sample Save and the app's code. The game was not touched. "Game code" means read, not seen live.

## Answer

- **The Local save names the character directly.** `UserInfo[0]` is the name of the character in play, and its place in the list `GetPlayersUsernames` is the character's index. The proof of a Frozen game already needs the Local save (#452), so this costs no extra read.
- **It can be wrong in one case only:** the player switched characters less than about 30 s before the freeze. No Script of the app switches characters. So if the Local save's heartbeat (`MinimizeTime`) is later than the start of the Run, and only the app played since then, the name is right.
- **The largest `PTimeAway_<char>` in the cloud Save is the second source.** It is right except after a switch, until the next cloud write: 5 minutes or more.
- **The index is the place on the main menu.** Page `floor(index / 6)`, place `index % 6` from the left, both counted from 0. The Save's `<char>`, the main menu and the in-game Players screen all use the same list.
- **Proof after the restart: "Currently_Playing!" on the in-game Players screen**, at once. The next Local save confirms it, but takes up to about 3.5 min.

## The sources

| Source | Names | Wrong when | How old |
|---|---|---|---|
| **Local save: `UserInfo[0]`** in `GetPlayersUsernames` | the character in play when it was saved | a switch in the last 30 s or so before the freeze | saved every 30 s in play, on disk up to 177 s later. After 3.5 min of freeze the last one is on disk (#452, #454) |
| **Cloud Save: largest `PTimeAway_<char>`** | the character of the last cloud write | from a switch to the next cloud write | every 240 game seconds, 5 min or more in real time |
| Players screen, read by the app before the freeze | what the game itself shows | the player switched after it was read | as old as the reading. Today only `cloudsave.ts` reads it |
| Local save: `OptionsList[15]` | place of the last character picked **on the Players screen** | the character was picked on the main menu, which does not set it. It says 0 here while character 2 is in play | **do not use** |
| Local save: largest `PlayerAwayTime` in `PlayerDATABASE` | as `PTimeAway`, for the Local save | as `UserInfo[0]`, which is simpler | - |

On this PC all of them but `OptionsList[15]` agree on index 2: `UserInfo[0]` in all three states of the Local save, the largest `PlayerAwayTime` in the same three, and the largest `PTimeAway` in the Sample Save.

**If the two main sources disagree**, the one with the higher `CloudsaveTimer` is the newer one. A cloud Save can also come from another device on which the account was played.

`UserInfo[0]` can be empty: on the main menu nobody is picked until a click. An empty value, or a name that is not in the list, means "not known".

## `PTimeAway_<char>`

- **Written:** at each cloud write, and only for the character in play (`_customBlock_CloudSAVE` adds the index of `UserInfo[0]` to the key; the write merges, so the others' values stay).
- **Value:** `TimeAway.Player / 1000`. In play that is set to the game's clock every game second.
- **At a switch on the Players screen** the game first writes the *old* character to the cloud and to the Local save, then loads the new one. 0.5 s after the new map is there the new character's time becomes the game's clock. So the new one is larger from its **first** cloud write on.
- **When that write comes:** the 240 s counter is not reset by the switch as far as the code read shows, so it takes from a few seconds to a whole interval.
- **Can another character's be larger later?** Not in normal play. The game's clock only goes forward: it runs slower than real time and is set to the server's time at the main menu. A time candy and a reroll of the time-away panel set `TimeAway.Player` back, but the same step sets it to the clock again.

## The place on the main menu

One list decides everything: `GetPlayersUsernames`, the account's names from Firebase (`_uid/<user>`, in key order).

| Where | What it does with the list |
|---|---|
| Save keys `..._<char>` | index of the name in the list, for writing and for loading |
| Main menu | place `t` on page `p` is entry `t + 6p` |
| Players screen | the same formula; 3 columns, 2 rows |

So `cloudsave.ts` is right to use the same page and place on both screens.

- **Created out of order:** not possible. Whichever empty place is clicked, the new name is sent with the index `list length`, so it goes to the end.
- **Deleted:** the game has no code that deletes a character. If support removes one, the list closes up, and the Save's keys and both screens would move together, because all three count in the same list. The app must not remember an index over a long time, only read it fresh.
- **More than 12 characters:** the formula goes on, `cloudsave.ts` stops at page 2. The game's table of level needs allows 11 characters without extra bought places.

### Traps when picking

| Trap | What happens | So |
|---|---|---|
| Changing the page | clears the pick | page first, then the character |
| The page arrow forward on a page with six characters | opens the next page even if it is empty | count the pages from the list, never look for the end |
| An empty place | starts making a new character | click only an index below the list's length |
| A second click on the picked character | very probably presses Play (the Play area moves under the mouse) | click once, then Play |
| A character on the **Players screen** (`x 232-773, y 103-361`, game coordinates) | **switches at once**, no question | when checking there, click only the arrows |

## Is the right one in play?

| Check | When | How sure |
|---|---|---|
| **Players screen:** "Currently_Playing!" stands at the expected page and place. The game draws it where the list entry equals `UserInfo[0]` | as soon as the map is there and the time-away panel is claimed | the game's own word. `locateActiveCharacter` in `cloudsave.ts` already reads it |
| **Local save:** `UserInfo[0]` with a heartbeat later than the new process's start | up to about 3.5 min | same source as before the restart, no input needed |
| Cloud Save: the largest `PTimeAway` | 5 min or more | too late to hold a Script for |
| The picture of the main menu | before Play | not usable yet: the app does not read names there |

A wrong pick costs little if it is caught here: the other character only gets its time-away gains claimed. It is a Script that goes on with the wrong character that does harm.

## For the other tickets

- **How does the app get back to the same character?** Suggested: read the Local save once the freeze is proven; take `UserInfo[0]`; the largest `PTimeAway` is the cross-check; check on the Players screen before the Script goes on. They disagree and the Local save is not the newer one, or the name is missing: stop and tell the player.
- **When does the app call the game frozen?** One more way the heartbeat can stand still in a game that runs: after a gap of more than 120 s in the game's loop (a PC that slept, a very long stall) the game does not write `MinimizeTime` again until the server has answered its question for the time (game code, `_event_Every025secs`, `_event_servertime`). Without internet that may take long. Frames keep changing then, so both signs are needed.

## Not seen live

1. The clicks on the main menu after a cold start (page, character, Play), and that a second click presses Play.
2. How soon after a switch the first cloud write comes.
3. A Local save written right after a switch.

Points 2 and 3 need a switch of characters, and the app never makes one. They matter only for a player who switches within 30 s before a freeze.

## Sources

- `N.js`: `_customBlock_CloudSAVE` (the `<char>` index, `PTimeAway`), `SceneEvents_10` (main menu: `_event_swappages`, `_event_PLAY`, making a character, `_customEvent_LoadAllData`), `ActorEvents_116` (Players screen: drawing, arrows, switch), `Design_23_23_EveryScene` (each second, `_event_servertime`, the 0.5 s after a map load), `_customBlock_AFKgains`.
- `lib/firebase.js`: the list of names (`Object.values` of `_uid/<user>`), the cloud write (`set` with `merge`).
- `docs/research/active-character-455/who.ts` reads the Local save. It prints places and times, never names. It needs `haxe.ts` and `leveldb.ts` from `prototypes/local-save-224/` on `research/local-save-224`.
