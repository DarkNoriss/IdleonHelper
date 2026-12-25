# The Daily Auto starts by the Save after the daily reset, and comes back by itself after an app start

_#617 of map #615. Not built. Builds on ADR 0090._

The player turns the **Daily Auto** on once. From then on it plays the **Daily plan** once each **Game day**: after the daily reset, as soon as a **Save** shows the new day. When the app was closed then, it starts at the first Save that shows that the day is not done. A late start runs at once, also at noon with the player at the PC: turning it on said so. A button "run today's now" comes with it.

It also comes back by itself after an app start, and so do the Autos of its **Daily steps**. Until now the **Queue** was empty after every app start and the player started each Auto again by hand. Whether each is on, and which Daily steps are done this Game day, is stored on disk by the main process and survives a restart, so nothing starts twice and nothing is forgotten.

- **The Save says which day it is, not the PC's clock.** The next reset by the game's clock is `TimeAway.GlobalTime` plus `TimeAway.ShopRestock`. The day is over once a Save's clock is past the reset noted for it, as `isSameDay` does for Minehead Auto (PR 606). The game's clock can be hours behind the PC's, so the PC's clock only says when to expect the new day.
- **A Save from before the app start starts nothing.** The view keeps the last Save over a restart, and an old one can arrive with a fresh `lastUpdated`. Opened at noon, the app could take yesterday's for today and play yesterday's steps. It waits for a Save whose game clock has moved on.
- **What was on comes back, what was off stays off.** An Auto comes back as the same **Queue item**, with its id and its arguments, so its session on disk goes on. Closing the app, a crash and a power cut turn nothing off.
- **The button** plays the steps of today that are not done, and none twice. With the Daily Auto off it does so once and leaves it off.

## Considered Options

- **At a time the player sets.** Rejected. A second clock can miss the reset, and what is lost at the next reset waits longer.
- **Only on a button.** Rejected as the only way to start: it is the safest, but the day is not played by itself. The button stays beside the automatic start.
- **A late start waits for the button.** Rejected. A day on which the app was closed at the reset would then be lost whenever nobody looks.

## Consequences

- An app start can now send input to the game with nobody at the keyboard. That is new.
- The Queue needs its Auto items on disk with their arguments. The view alone cannot give them back: it sends an Auto's settings only while that Auto's page is open.
- The start is a few minutes late. A Save can be about 5 minutes behind the game.
- Without a Save of the new day nothing starts: the game closed, the player signed out, or a PC that sleeps.
- What the game does with the reset when it was closed over it is a `guess` (`docs/game-data/construction.md`). The live check has to look at it.
- **Not asked:** whether the standing setup lives in the owner's installed app. Nothing here is decided from it.
- This ADR does not decide whether turning on the Daily Auto also starts the Autos (#619), what makes a step done (#620), what pause, stop and panic leave behind (#629), or what happens while the player uses the game (#630).
