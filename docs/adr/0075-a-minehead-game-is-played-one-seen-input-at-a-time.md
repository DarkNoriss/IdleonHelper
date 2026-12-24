# A Minehead game is played one seen input at a time, and a stop leaves it standing

_#545 of map #537, on the findings of #538 and #539 (branches `research/minehead-save-and-formulas` and `research/minehead-screens`). Built so far: the `finish` mode, and the look for an unfinished game in Research and the Sushi Station (#568); the `play` mode (#569)._

A **Minehead game** cannot be left: Escape, the X and the menu buttons do nothing until it is won or lost. Nothing runs down in it either. So the **Script** can always take the time to look, and it can stop at any moment without losing the try.

## One input, then a read

The Script sends one input and sends the next only when a read has shown what the last one did (ADR 0070). It never sends two tile clicks, or a tile click and ATTACK, back to back.

| Input                                    | It landed when                                         | Not seen within 1.5 s                                         |
| ---------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| a tile                                   | that tile is no longer covered                         | click the same tile again, but see square 166 below           |
| the button that shows a **Depth Charge** | one more Depth Charge is open, or the button is broken | click it again only while its uses and its look are as before |
| ATTACK                                   | the HP fell or is gone, or the tiles leave             | send it again: with no tile revealed it does nothing          |
| START                                    | the Opponent tab is gone                               | click again only while START still shows                      |

After three clicks that did nothing the Script closes a **Lava message** if there is one and tries three more. Then the **Run** fails and says that a game stands. A picture that stands still is the **Freeze check**'s to judge, not the Script's.

**A new Turn** begins only when all of its tiles are covered in two reads in a row, after ATTACK was seen or a life was seen to go. Then a late click can do no harm: the game drops every click until the new tiles lie still, 3.8 s after the old **Turn**, and the longest stall measured is about 1 s.

**Square 166** can save the first tile of a **Turn**: it stays covered although a Depth Charge is under it. A second click there would set it off. So when the first click of a Turn shows nothing, and the account has the square or that cannot be told, the Script leaves that tile for the rest of the Turn and clicks another.

## What is read

After each click one read of the whole grid, since a Jackpot opens other tiles too, with the lives and **Blocks**. The **Golden Tiles** left, the uses, the additive bonus, the crowns and the HP are read at the start of each Turn, and the **Hit** before ATTACK.

- **A tile that cannot be read** is read again for up to 1.5 s, as covers fly over their neighbours. Then the lives decide: one less, and it was a Depth Charge that ended the Turn; a Block less, and it was one that did not. Else it counts as revealed and adds nothing (ADR 0074).
- **Lives and Blocks are told by colour**, not by place: a **Block** is drawn over a life, so one Block and four hearts are 5 lives, and the heart shows once the Block goes (game code, and the Frames of #539; corrected with #567).
- **The Hit has two sources**: the one shown before ATTACK and the fall of the HP after it. If the first cannot be read, the Script attacks all the same and compares by the second.
- **A Lava message** covers ATTACK and the Hit. It is closed at the start of a Turn, before a tile is revealed, when a click that slips onto ATTACK does nothing. If it comes in the middle of a Turn, its X is clicked at Frame y 50, 4 px clear of ATTACK.

## The end of a game

It is won when the HP is gone, and lost when no life is left. The screen then closes by itself. The Script opens it again, which it needs for the next game anyway, and the Opponent tab confirms it: another **Opponent** after a win, the same after a loss. The tab wins over what was seen before.

## A game that was stopped

**A stop or a pause takes effect at once, also in the middle of a Turn.** The game then stands as it was, an **unfinished game**, and the log says so. Until it is finished no other Script can work.

**Every Run that uses the Minehead screen first looks for an unfinished game and plays it to the end**, whoever began it, before it closes panels or travels, since neither works in a game. It takes over the Turn with the tiles already revealed. What the screen does not show, base damage, the number of Depth Charges and a tile saved by square 166, comes from the app's memory of that game while HP and lives still fit it. Else the Save gives the first two, and the first Hit shown corrects base damage. This does not loosen ADR 0074: without a measured number no new game is started, but one that is running can only be played on.

**The Minehead page always has a small `finish` button** (#568). A game the player began is unknown to the app until a Script has looked at the screen, and `finish` does nothing when none stands. Once the app knows of a game, the page also says so and offers `finish` there.

**One exception** (#546): with playing switched off, **Minehead Auto** leaves a game that the app did not begin to the player. It sends no input and looks again later. A game is the app's when it is the first one seen after the app clicked START (#571); that is kept with the unfinished game.

**A Script that clears the screen before it starts** (Research, the Sushi Station) looks for an unfinished game there. If one stands, its Run ends without input, says so, and comes back later if it is one that comes back. The older Scripts do not look. At worst such a Script opens a tile, which can cost a life or the try (#546).

After a **Game restart** the unfinished game is gone and its try with it. The next Run sees the Opponent tab and goes on from there.

## Considered

- **Finish the Turn or the game before a stop takes effect.** No other Script would meet an unfinished game. Rejected: a stop must work at once, a game takes 1.5 minutes or more, and nothing is lost by waiting.
- **Lose the game on purpose to get out.** Rejected: it throws a try away and takes nearly as long as playing.
- **Click on without waiting for each read.** Rejected: it saves some tenths of a second a tile, and a Depth Charge must be seen before the next choice.
- **Hand the unfinished game to the player.** Rejected: **Minehead Auto** would stand still, with every other Script.

## Not proven

No click was lost in the four games of #539, but the game was quiet. Not seen live: a Lava message over the screen, square 166's save, a game taken over in the middle, and any grid but 7x4.
