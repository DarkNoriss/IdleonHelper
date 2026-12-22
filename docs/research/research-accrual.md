# Research: when EXP and Insight accrue, and what collects them

Research for wayfinder ticket #364 (map #362). Builds on `research-save-and-formulas.md` (#363, branch `research/research-save-and-formulas`), whose field names it uses.

## Sources

- **N.js**: `distBuild/static/game/N.js` in the installed Steam game's `app.asar` (file dated 2026-12-20), read 2026-12-22. `@n` is the character offset in that file.
- **Electron shell**: `src/main/index.js` in the same `app.asar`.
- **Live**: the game was running. The Local save was read in place, read-only, over several game saves (see "Live check"). No click was sent and nothing was spent. The screens were not looked at: that is #365.

Confidence: **live** = seen in the running game's own saves; **game code** = read in N.js; **guess** and **unknown** as stated.

## Short answer

1. **There is no payout to collect.** With the game open, a timer adds 1 s to the bank every second and pays it at once, on any map, with no screen open and no click. (live)
2. **An open game earns 100% of its own clock, a closed one the Research AFK rate** (about 73% here by #363, not measured). There is no cap on time away in this code. **But the game's clock can run slow**: while watched it ran at 76% of real time (live), which takes most of the gain of an open game over a closed one.
3. **Insight levels are not lost.** A payout gives an Observation at most one level, but the rest of its EXP stays, and the next payout, a second later, gives the next level. After a long absence the levels catch up at one per second per Observation.
4. **Time away is paid about 1 s after login, with the layout saved at the time.** No Script can get in between. The layout that counts for time away is the one left when the game closed.
5. **The character logged in first after an absence sets the rates of the whole bank**: its gear, its AFK rate, its level's open Observations. The EXP then goes to every character.
6. So a Script earns more by a **better layout sooner**, not by collecting. The only things to "collect" are two extras: a tournament registration (12 h, needs a purchase this account lacks) and the item `Quest115` (2 h each, 4 in the chest here).

## The bank and its payout

The bank is `Research[7][3]`, in seconds. Four things add to it:

| Source | Adds | Rate | Where |
|---|---|---|---|
| Timer, game open | 1 s each second; on map 300 0.1 s each 0.1 s, the same rate | 100% | @13734936 |
| Time away | seconds away x AFK rate, the rate at most 100% | AFK rate | `AFKcode("Sailing")` @5070296 |
| Tournament registration, with event shop 46 owned | 43,200 s, once per tournament day | 100% | @13413480 |
| Item `Quest115` ("2 Hours of Research progress"), held down | 7,200 s each | 100% | @8352179 |

One event, `"g"` of `_customEvent_ResearchStuffs` (@13624200), pays it. It runs when the bank is above 0 and is called from two places only: the timer above, and the opening of the Research screen (@13218420). In order it:

1. gives Research EXP: total rate x bank / 3600, to **every** character (`giveEXP(20)`);
2. for each Observation open at the active character's level: adds Insight EXP, then, if that reaches the requirement, subtracts it and adds **one** level;
3. adds Minehead currency: its hourly gain x bank;
4. adds Sushi Station bucks (when they have a rate or square 189 is owned) and fuel, at their hourly rates x bank; the fuel is **not** held to the cap here;
5. adds the bank's seconds to the Sparks once for each of the 15 Fires that is Potassium (type 4);
6. sets the bank to 0.

Nothing else in N.js grants Research EXP or Insight. Time Candy gives none: it moves only `TimeAway.Player`, not the clock the bank uses.

**The rates are those of the payout's moment**: Lenses, Grid shapes, squares, Insight and gear. With the game open that means the current second, so a new layout pays from the next second. The test in step 2 also runs for Observations with no Monocle, so EXP left over from an earlier payout still turns into levels after the Monocle has moved.

**What a Lens slot counts for**: the payout reads all 80 slots, not only the owned ones. A Lens on an Observation counts whatever the level of the character, as long as that Observation is open at that level. This narrows #363's "only the first `MagnifiersOwned` slots count", which holds for what the screen shows and lets the player move.

## Time away

- `TimeAway.Sailing` is the clock. While the game runs it is set to the game's time every second (@15261286). At 0.5 s and 5.5 s after every map load (@15445462), the game takes `now - TimeAway.Sailing`; above 10 s it calls `AFKcode("Sailing", gap)`, which fills the bank, then resets the clock.
- **No cap** on the gap was found for this call. The 2e8 s limit in the code is for the character's own AFK gains.
- The gap is account-wide: it runs from the last second **any** character played. Time on the character screen counts as away.
- The bank is filled at 0.5 s and paid at the timer's first tick, 1 s after the map loads.
- **The PC asleep, or the game frozen, for over 120 s**: the game notices, asks the server for the time and handles the gap as time away, at the AFK rate (@15204522, @15314055).
- **In the background or covered**: the window is made with `backgroundThrottling: false` and a comment says the game should "run fine when minimized". So it is not meant to slow down there; whether it does is not tested.
- A map change restarts the timer, so it loses up to 1 s plus the loading time when that is under 10 s. Not worth planning around.

## The slow clock

- The engine counts at most 200 ms per frame (`onUpdate` @1667473). Whenever a frame takes longer, the game's own time falls behind real time, and with it every timer, Research included.
- Live, it fell behind by 24% over 353 s. **The cause is not established.** At the time the PC was 85% busy on 12 threads and the game's renderer used 0.88 of one core. A busy PC, a locked session or the game's own load are all **guesses**.
- **The lost time is not gone for good, by game code**: the game's clock is set from the server at the next login, and the difference to `TimeAway.Sailing` then counts as time away, paid at the AFK rate. So each lost second costs 1 minus the AFK rate, about 0.27 s, and arrives late. Not seen live.
- It matters for measuring: EXP per hour must be taken against the game's clock (`GlobalTime` or `CloudsaveTimer`) to judge a layout, and against the wall clock to judge what the player gets.

## Which character

- Every character gets the same EXP. Only the active one turns it into levels (`_event_LevelUps`, every 150 ms, on `Lv0` of the active character). A character that is played after a long time catches up level by level in seconds.
- Research **levels are per character**. The grid, the Insight, the Lenses, the shapes and the bank are shared.
- The active character matters for the rate through: its level (which Observations are open, so which Lenses pay), its `%_RESEARCH_EXP` gear, King Doot's Divinity condition (#363), and, for time away, nothing else that was found.
- **A character at Research level 0 gets no timer and no bank**: both test `Lv0[20] > 0`, and the timer is set only when a map loads. The clock is reset all the same, so time away would be lost if it is still 0 at 0.5 s.
- **A character with a very low level, logged in first after an absence, wastes the bank**: it has 5 Observations open at first and rises only a few levels before the payout. On this account one character is at level 0 with unspent EXP; the others are at 60 and the active one at 68. Levels 60 and 68 both have 29 Observations open, so between those only gear matters.

## The Sushi Station and Minehead

- With the game open they are paid each second, like Research. No Research action changes that.
- After time away, bucks, fuel and Sparks come in one lump, at the **Research** AFK rate.
- Fuel can be over the cap in the Save. The next draw of the Sushi Station screen cuts it to the cap; with Overtuned Fuel (upgrade 28) the rest becomes Overtuned Fuel, without it the rest is lost (@13473850; the same as in `docs/game-data/sushi-station.md`).
- The two extras below pay the Sushi Station and Minehead too: 12 h or 2 h of each.

## The extras

- **Tournament registration**: gives 12 h at 100% once per tournament day (`OptLacc[511]` holds the last day registered, plus 1), if event shop bonus 46 ("Research Registrant") is owned. **Not owned here**: its letter `T` is not in `OptLacc[311]`. Buying it is the player's choice. For an account with the game open all day it adds up to 50% Research.
- **`Quest115`**: 2 h each, from quests and event rewards. **4 in the storage chest here**, 8 h in all. They pay at the rates of the moment, so they are worth more after the layout and the squares are improved. They do not run out, so there is no hurry. Using one is one-way.
- Boosted or daily rolls, Minehead games and jelly operations do not add research time.

## Live check

Four Local saves in a row, character level 68, map 263, no menu open, nothing touched, Windows session probably locked (a `LogonUI` process was running):

| Between saves | Wall clock | Game clock (`TimeAway.GlobalTime`) | Seconds paid, from the Insight of Observation 6 | Research EXP |
|---|---|---|---|---|
| 1 to 2 | over 142 s | 120 s | 120.00 | +443,512 |
| 2 to 3 | 176.7 s | 120 s | 120.00 | +443,512 |
| 3 to 4 | 176.6 s | 150 s | 150.00 | +554,390 |

The wall clock is when the watcher, polling each second, first saw the save; its first save was already on disk, so row 1's wall time is only a lower bound for the true gap.

- The payout runs by itself, with the Research screen closed, and the bank reads 0 in every save.
- The EXP rate is 13,305,367 per hour of **game** time, the same as #363 measured.
- Two idle characters checked, the level 0 one among them, rose by the same EXP as the active one.
- Minehead currency, fuel and bucks rose in the same proportion as the paid seconds.
- **The game's clock ran slow**: 270 s of game time in 353 s of real time, 76%. All of Research ran at 76% with it. See "The slow clock".

## What this means for the other tickets

- **#367**: "more frequent payouts" are worth nothing with the game open. A plan can treat EXP and Insight as continuous, with the rates changing at each Insight level. For time away, the whole gap is paid at the Insight levels held at login.
- **#368**: with the game open the horizon is real time. A layout for time away need not differ from the one for play, except that Insight gained during the gap does not raise EXP within the gap.
- **#369**: "collect the banked time" is **not a job**. The candidates left are Lenses, shapes, squares and, as extras, `Quest115` and tournament registration.
- **#372**: "Insight levels lost" cannot set the next-run time, since none are lost. What can: a new Research level (points), an Insight level that changes the best layout, a new Observation, the daily rolls. The order "layout before payout or after" does not matter either.
- **#365**: compare the game's clock with real time once with the session unlocked and the PC idle.
- **Live acceptance** (map fog): compare layouts by EXP per hour of game time.
- **#366**: moving the active character to another map does not stop Research.

## Not known

- The real AFK rate of this account. It can be measured across one closed stretch: rise of Insight EXP / its rate = bank seconds; divide by the time away.
- Why the game's clock ran slow, how often it does, and whether the Scripts' own captures add to it.
- Whether the time lost to a slow clock is really paid at the next login.
- Whether the timer runs in dungeons (maps 20 to 23) and event minigames.
- A login after time away was not watched live; the order at login is game code only.
