# The Daily Auto starts by the Save after the daily reset, and comes back by itself after an app start

_#617, #629 and #630 of map #615. The Autos and a paused Queue come back after an app start (#673), and so does the Daily Auto, with its button (#675); "stop today's plan" and what a long block leaves behind are not built (#677). Builds on ADR 0090. The short entries of the **Due list** are played all day (ADR 0092); this is about starting the **Daily plan**, coming back, and stopping._

The player turns the **Daily Auto** on once. From then on it plays the **Daily plan** once each **Game day**: after the daily reset, as soon as a **Save** shows the new day. When the app was closed then, it starts at the first Save that shows that the day is not done. A late start runs at once, also at noon with the player at the PC: turning it on said so. A button "run today's now" comes with it.

It also comes back by itself after an app start, and so do the Autos of its **Daily steps**. Until now the **Queue** was empty after every app start and the player started each Auto again by hand. Whether each is on, and which Daily steps are done this Game day, is stored on disk by the main process and survives a restart, so nothing starts twice and nothing is forgotten.

- **The Save says which day it is, not the PC's clock.** The next reset by the game's clock is `TimeAway.GlobalTime` plus `TimeAway.ShopRestock`. The day is over once a Save's clock is past the reset noted for it, as `isSameDay` does for Minehead Auto. The game's clock can be hours behind the PC's, so the PC's clock only says when to expect the new day.
- **A Save from before the app start starts nothing.** The view keeps the last Save over a restart, and an old one can arrive with a fresh `lastUpdated`. Opened at noon, the app could take yesterday's for today and play yesterday's steps. It waits for a Save whose game clock has moved on.
- **What was on comes back, what was off stays off.** An Auto comes back as the same **Queue item**, with its id and its arguments, so its session on disk goes on. Closing the app, a crash and a power cut turn nothing off.
- **The button** plays the steps of today that are not done, and none twice. With the Daily Auto off it does so once and leaves it off.

## What a stop leaves behind (#629)

**The player's last word holds, also over an app start.**

- **Pause:** a **Queue** that was paused is still paused after an app start. The player pauses and resumes it at the Queue (#722). A pause cancels the Run in progress; an Auto runs again after the resume. The cancelled Run may take a moment to end, and a resume before then waits for it, so there are never two Runs of the Queue at once (#684).
- **× and "clear all":** an Auto taken out of the Queue is off until the player starts it again or turns the Daily Auto on anew. Its steps are skipped with that reason. × on the step in progress stops that Auto, and the plan goes on. The button's plan does not put such an Auto back either, whether its step has not run yet, waits after a part (#760, #762) or waits for its character (#758): the step is skipped at the plan's next round. That waits for the first Save, and for a Run that the plan has asked for to end, also one that has not started because the Queue is paused or Blocked or a long Run is ahead of it. Until then the step reads waiting; when the plan runs out of time first, it stays so, and only a new press goes on. "Run today's now" pressed anew brings it back, as does switching the step off and on or turning the Daily Auto on. With the Daily Auto on the button does so only once the player has started the Auto again. This is not kept on disk, nor over a new Game day: the button's plan ends with either, and only a new press starts another. An Auto that its own failure took out is not one that the player took out: the button's plan may put it in for its step.
- **Panic** does the same to every Auto and also turns the Daily Auto off.
- **A button "stop today's plan"** beside the switch: the Run in progress ends by itself, and the Daily Auto starts nothing more until the next Game day or until "run today's now". It stays on for tomorrow, and the Autos go on by themselves.

## One app per data folder (#673)

**A second dev app uses its own data folder, and a second app on the same folder brings no Auto back.** Two apps that both brought them back would send input to the one game together.

- The first app to start on a data folder takes its **owner mark** and has it until its process ends. Only the owner brings Autos back and writes down which are on. Another app says in its log and at the Queue that nothing was brought back; what the player starts there by hand runs, and is not kept.
- The mark is a lock that the operating system holds for the process: an exclusive SQLite transaction on `queue-owner.lock`, which is never written to. A live owner is one whose lock is in force. The lock goes with the process, however it ends, so there is no old mark to judge, and of two apps that start at once exactly one gets it. The app has to keep a reference to it: without one the garbage collector closes it.
- When the owner ends, an app that already runs does not take over: the next start does.
- It holds for one folder. The installed app and a dev app have different ones (`%LOCALAPPDATA%\com.idleon.helper\<channel>`), so both bring back what was on in them.

## What is stored (#673)

`queue-autos.json` in the data folder: whether the Queue is paused, and each Auto with its Script, Queue item id, args and whether it is on. The last Auto of a Script stays there as off when it is taken out. It is written at once at every change, a new file in the place of the old one.

- **Off is what the Queue no longer has.** An Auto that ends by its own fault is off, as its page shows. The one exception: when the backend is gone the app can play nothing until it is started again, so an Auto that fails then still counts as on, until "clear all" or panic; the Queue says so. A PC that shuts down can end the backend first.
- **A file that does not read as a whole starts nothing**, says so at the Queue and is put aside.
- **"Moved on" is measured from the first Save of the server after the app start.** That one can be from before the start, so it only gives the clock to compare with. The Autos start at the next, about 5 minutes later.
- An Auto that the player starts by hand waits for nothing.
- A character that an Auto left off its map when the app died is brought home by the Auto that comes back (ADR 0110).

The **Daily Auto** has its own file, `daily-auto.json` (#675, `src/bun/daily-auto/`): whether it is on, the switch of each entry the player set, and the steps of the last **Game day** it played, with the reset that ends it by the game's clock.

- **A step is written down before the Queue is asked for it**, and again when its Run starts. When that cannot be written, no step is asked for, no Auto is held, and the block says so.
- **After an app start** a step that was asked for and had not started is asked for again. One whose Run was playing counts as failed, so it gets the one more try at the end (ADR 0093).
- **A new Game day** needs a Save whose clock is past the noted reset and that names another reset, more than 12 hours later: the two clocks of a Save can be seconds apart, and a game clock that was behind and is set right may move the named reset by as much as it was behind. The plan would run twice. Only the Save's own clocks tell the day; the PC's is not asked.
- **The button with the Daily Auto off** puts an Auto that is not in the Queue there for its step alone and takes it out again. Only that Queue item is borrowed, never one of the player's of the same Script. `queue-autos.json` keeps what it said of the Script before, so an app that dies does not bring the borrowed Auto back; × on it turns the Script's Auto off there too. Turning the Daily Auto on makes it the player's own if its step is on. One that was told meanwhile to run once more and end is no Auto any more: the plan leaves it in the Queue, that Run brings the character home, and the item then goes by itself. It is not kept as on either, so an app that dies before that Run does not bring it back. The one plan itself is not kept: the button is there after an app start. When no Run of its plan could start for 30 minutes, what is left of the plan is dropped and the block says so: nothing is played hours later with nobody there. It does not matter what it waited for: a Save, the Due list, the settings of an Auto, or a paused or Blocked Queue. For a step that goes on later the 30 minutes count from the time it asked for. A Run that did only a part of its step gives the plan no more time, and 4 hours after the press the plan ends whatever its steps answer. It also ends with a sign-out and with its Game day (#676).
- **The button** also asks again for a step that failed or was skipped, never for one that is done or that said that another try is not safe.
- **The visits for short entries** (#676) are in the same file: the shortest gap, when the last visit ended, how many there were this Game day, and how the last Run for each entry went. A visit is written down before the Queue is asked for it, so an app that dies in one keeps the gap. A file from before has none of it, and still reads.
- What does not read turns it off, as for the Autos, and only the owner of the data folder plays a plan.

## While the player plays (#630)

Nothing special at first: the steps run as the Autos do today, and the player pauses the Queue to play. A notice before the first step can be added later without changing the plan.

## Considered Options

- **At a time the player sets.** Rejected. A second clock can miss the reset, and what is lost at the next reset waits longer.
- **Only on a button.** Rejected as the only way to start: it is the safest, but the day is not played by itself. The button stays beside the automatic start.
- **A late start waits for the button.** Rejected. A day on which the app was closed at the reset would then be lost whenever nobody looks.
- **A stop counts for this Game day only**, or only until the next app start. Rejected: the app would send input again after a panic, with nobody at the keyboard. A day not played shows on the dashboard; that is the smaller mistake.
- **Wait until the player leaves mouse and keyboard alone.** Rejected for now: use of the PC is not use of the game, and a day can pass without a start.

- **A mark with the process id in it**, checked for being alive. Rejected: Windows gives ids out again, and two apps can both find the same old mark and both take it.

## Consequences

- An app start can now send input to the game with nobody at the keyboard. That is new.
- The Queue needs its Auto items on disk with their arguments. The view alone cannot give them back: it sends an Auto's settings only while that Auto's page is open.
- The start is a few minutes late. A Save can be about 5 minutes behind the game.
- Without a Save of the new day nothing starts: the game closed, the player signed out, or a PC that sleeps.
- What the game does with the reset when it was closed over it is a `guess` (`docs/game-data/construction.md`). The live check has to look at it.
- **The standing setup lives in the owner's installed app**, not in a dev app from a worktree (the owner's word).
- **The installed app has no panic key today**: Ctrl+Shift+Q and the command server exist in dev builds only. Whether it gets one is open.
- Whether turning on the Daily Auto also starts the Autos, and how a step ends, is in ADR 0093.
