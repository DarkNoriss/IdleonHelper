# The Sushi Station raises alerts, and a Script uses one Shaker

_#822. Amends ADR 0119 (a fourth **Script**; the Shakers have one again) and 0113 (the **Dashboard alerts** are those of more than one feature)._

Since ADR 0119 nothing plays the Sushi Station by itself, and nothing told the player when a start is worth it. The owner wants the dashboard to say so, each alert leading to the Sushi Station's page, which has the **Script** that does it. He calls the Shakers "spices".

## The Spice Script

`world7.sushiStation.spice` takes one Shaker as its argument: `salt`, `pepper` or `saffron`. The page has a button for each. A **Run** goes to the World 7 town as the other three do, opens the station, reads the **Board**, the fuel and the use counts, clicks that one Shaker **once** if it gains something now, sees the use confirmed, and closes the station. It buys nothing and clicks no other Shaker.

**For Salt and Pepper it fills the Board first.** Both gain on every sushi on the **Board**, so they go on a full one. But the **Cook Script** ends with at most one sushi of each **Tier**: an account with many **Slots** (the Sample Save has 100) almost never shows a full Board, and a use that only waits for one would never come. The old Auto used them in the middle of its **Cycle**, on the Board filled for the held **Burst**. Spice does the same with a round of Cook's own (`runCookRound` with `onFilled`): the **Slot layout** and the **Fires**, the **Cook tier**, the **Cooks**, and with Heat of the East Wind the sort; then the one click, and no **Merge**. The player's settings for the Cook tier and the Fires hold for it too. A Board that is full already is used as it is, and Saffron fills nothing.

- **When a use gains something** is what the Sushi **Auto** went by (`shakerNow`, and `shakerOnFilled` for the Board as it will be filled, in `src/shared/sushi/shakers.ts`). It is asked before anything is Cooked:
  - **Salt**: the fuel on hand fills the **Board**, or it is full, and at least one lift is expected on it.
  - **Pepper**: the same, and the full Board holds a **Tier** that is no Perfecto yet.
  - **Saffron**: there is a sushi on the **Board**, as it pays hours of what they earn. The Auto did not ask for one; it never got to an empty **Board**.
  - **All three**: with Shake N' Bake and without Overtuned Fuel, a use waits for room for 10 h of fuel under the cap, unless the cap never holds that much or 7 uses are left. For Salt and Pepper that is the fuel the Cooks leave.
- **A use that waits is no failure.** The Run ends well and its log says why.
- **A click the screen does not confirm fails the Run**, and is not made again. A count that can no longer be read after the click confirms nothing.
- **It does not start over after a freeze**, unlike the other three: nobody knows whether the use was spent.
- **Its buttons are no development default**, as a use cannot be taken back.

## The alerts

- **Upgrade**: the **Upgrade Script** would buy something, by the same function (`decideUpgrade`) with the same terms and the player's reserve. That is the pick it ranks first of those it can pay, not the best of all: a better one that costs more does not hold the Script back either.
- **One for each Shaker**: it is owned, a use is left and `shakerOnFilled` says that it gains something, by the **Board**, the fuel and the fuel bar of the **Save** and the page's settings. The **Advisor** goes by the same function, so its words and the alerts agree on Salt and Pepper.
- **None for Cook**: the fuel is at its cap almost always, so the alert would always be on.
- **None at all** while the active character cannot get to the World 7 town, as for Research.
- An alert goes when its Run has sent input in the station, also when that bought or used nothing, and comes back only by a **Save** written after that.

**The settings of the page** reach the main process when the window opens and at each change. The Upgrade alert needs the reserve, the Salt and Pepper alerts the Cook tier, and their Runs carry the settings, so whoever starts one keeps to them too.

**Each feature has its own look and its own worker** (ADR 0014), and the dashboard shows one list. A look at the Sample Save took 40 to 120 ms. It has no fallback on the main thread. The list waits for the first answer of every feature, so "nothing needs you now" is said of all. When one feature's look fails, the others' alerts stand and the list names what is missing. A look that gives no answer in 60 s has failed too, and its worker is replaced at the next Save.

## Considered

- **An alert for "bucks saved for N hours".** Rejected: it fires with nothing good to buy, and is silent on a cheap strong **Upgrade**.
- **An alert only when the best Upgrade of all is affordable.** Rejected: it would be silent while the Script has something to buy.
- **The Advisor's plan as the rule for the Shakers.** Rejected as it was: it judged them on the **Board** after the **Merges**, which Spice does not make. The Advisor now goes by the rule of the Script.
- **Organize before a Saffron**, in the Run or in the alert. Not done: for Saffron, Spice moves nothing. Saffron pays the most on an organized **Board**, and the alert says so.
- **Using a Shaker whatever the rules say, as the player asked for it.** Not done, so that the alert and the Run agree. Without Overtuned Fuel a use near the fuel cap waits.
- **One Script for each Shaker.** Rejected: they differ only in the button they click.

- **Salt and Pepper only on a Board that is full already.** Built first, and rejected: on an account with many Slots neither the alert nor the button ever did anything.
- **Organize after the use.** Not done: the full, sorted Board is what the next Cook Run starts on. The player who does not go on with Cook starts Organize.

## Not verified

Nothing of this was played in the game. The clicks and how a use is confirmed are those of the old **Auto**; a Run that does only this is from tests on Recordings.
