# The Sushi Station raises alerts, and a Script uses one Shaker

_#822. Amends ADR 0119 (a fourth **Script**; the Shakers have one again) and 0113 (the **Dashboard alerts** are those of more than one feature)._

Since ADR 0119 nothing plays the Sushi Station by itself, and nothing told the player when a start is worth it. The owner wants the dashboard to say so, each alert leading to the Sushi Station's page, which has the **Script** that does it. He calls the Shakers "spices".

## The Spice Script

`world7.sushiStation.spice` takes one Shaker as its argument: `salt`, `pepper` or `saffron`. The page has a button for each. A **Run** goes to the World 7 town as the other three do, opens the station, reads the **Board**, the fuel and the use counts, clicks that one Shaker **once** if it gains something now, sees the use confirmed, and closes the station. It buys, **Cooks** and moves nothing, and clicks no other Shaker.

- **When a use gains something** is what the Sushi **Auto** went by, kept as it was (`shakerNow` in `src/shared/sushi/shakers.ts`):
  - **Salt**: the **Board** is full and at least one lift is expected.
  - **Pepper**: the **Board** is full and holds a **Tier** that is no Perfecto yet.
  - **Saffron**: there is a sushi on the **Board**, as it pays hours of what they earn. The Auto did not ask for one; it never got to an empty **Board**.
  - **All three**: with Shake N' Bake and without Overtuned Fuel, a use waits for room for 10 h of fuel under the cap, unless the cap never holds that much or 7 uses are left.
- **A use that waits is no failure.** The Run ends well and its log says why.
- **A click the screen does not confirm fails the Run**, and is not made again.
- **It does not start over after a freeze**, unlike the other three: nobody knows whether the use was spent.
- **Its buttons are no development default**, as a use cannot be taken back.

## The alerts

- **Upgrade**: the **Upgrade Script** would buy something, by the same function (`decideUpgrade`) with the same terms and the player's reserve. That is the pick it ranks first of those it can pay, not the best of all: a better one that costs more does not hold the Script back either.
- **One for each Shaker**: it is owned, a use is left and `shakerNow` says that it gains something on the **Board** of the **Save** as it is.
- **None for Cook**: the fuel is at its cap almost always, so the alert would always be on.
- **None at all** while the active character cannot get to the World 7 town, as for Research.
- An alert goes when its Run has sent input, and comes back only by a **Save** written after that.

**The settings of the page** reach the main process when the window opens and at each change. The Upgrade alert needs the reserve, and its Run carries the settings, so whoever starts it keeps the reserve too.

**Each feature has its own look and its own worker** (ADR 0014), and the dashboard shows one list. A look at the Sample Save took 40 to 120 ms. It has no fallback on the main thread. The list waits for the first answer of every feature, so "nothing needs you now" is said of all. When one feature's look fails, the others' alerts stand and the list names what is missing.

## Considered

- **An alert for "bucks saved for N hours".** Rejected: it fires with nothing good to buy, and is silent on a cheap strong **Upgrade**.
- **An alert only when the best Upgrade of all is affordable.** Rejected: it would be silent while the Script has something to buy.
- **The Advisor's plan as the rule for the Shakers.** Rejected: it judges them on the **Board** as it will be after **Cooks** and **Merges**, which Spice does not make.
- **Organize before a Saffron**, in the Run or in the alert. Not done: Spice moves nothing. Saffron pays the most on an organized **Board**, and the alert says so.
- **Using a Shaker whatever the rules say, as the player asked for it.** Not done, so that the alert and the Run agree. Without Overtuned Fuel a use near the fuel cap waits.
- **One Script for each Shaker.** Rejected: they differ only in the button they click.

## Not verified

Nothing of this was played in the game. The clicks and how a use is confirmed are those of the old **Auto**; a Run that does only this is from tests on Recordings.
