# Doublers are ranked by what they add for good

_Uses the ln units of ADR 0013 and ADR 0038's realized **Progress** per hour. Leaves the shop's own score (ADR 0013, 0022, 0052) as it is. #379 of map #376._

A **Doubler** placed on an **Upgrade** can never be taken back, and the player places it by hand. So the **Doubler ranking** counts only what lasts and what has been confirmed, and each row says why it stands where it does.

**The score** of a **Doubler** on an **Upgrade** is the gain in `ln(buying power) + ln(Progress per hour) + ln(Knowledge)`, the station with the **Doubler** against the same station without it:

- **Buying power** is bucks per hour over what **Upgrades** cost: bucks per hour, times a day's Saffron uses, times `1 + Q36/100` (Wholesale Pricing). A buck is worth what it buys, so 1.79x cheaper **Upgrades** count like 1.79x the bucks.
- **Progress per hour.** Under the **Fill hold** it is the Cycles an hour of ADR 0052 with the fuel cap taken as bought and the **Cook tier** held at today's. Without Heat of the East Wind it is the shop's (`cookProgressPerHour`). Salt's lifts count at the realized **Progress** per hour, or at the shop's without the Wind. With the Wind and no **Cycle summaries** they count nothing.
- **Knowledge** is what the levels multiply after **7 days** at today's **Creations** an hour, each level at its real, rising price, against the same 7 days without the **Doubler**. It is never `rate x hours`.

**The rules around it:**

- **No Bonus horizon.** A gain in bucks, cost or **Progress** holds at every hour, so the hours cancel. Only Knowledge needs a length, and it is flat from a week on.
- **Levels.** A row is scored at the higher of its level now and the level where the next one costs more than 15 minutes of bucks. Both sides of the comparison take that level.
- **Greedy.** The best row takes the first place, the rest are scored again with it doubled, and so on.
- **Rows that cannot take one yet** (Research too low) are never numbered and never change the order. They show at the place their score would give them, with the Research level they need.
- **Caps as they are.** The free-use chance is cut at 60 % with today's Knowledge.
- **What only the game's code says does not move a row.** Doubled Sasaphrax Saffron would pay an hour of every new sushi's bucks from Lv 15 up. Nobody has seen it, so it is shown beside the row and scored 0.
- **Settings do not count.** A placement outlives the **Priority** and the **limited mode**.
- **Under 1 %** a row is not a placement to advise. It is named with the reason it gains nothing.

**Auto** places no **Doubler**, as #217 decided. Whether it should is #382's question, and waits until the account owns one (#389).

## Why

**Bucks have one use.** As far as the app's formulas and the Game-data doc know, bucks buy **Upgrade** levels and nothing else. Hourly Wage Meter's +53 % and Wholesale Pricing's 1.79x then do the same thing: the same hour buys more levels. Scoring by bucks per hour after a week of buying gives Hourly Wage Meter 0.47 and Wholesale Pricing 0.05 (#378). It counts the income of one as an end in itself and the savings of the other only through what they buy. By that second measure Hourly Wage Meter's extra buying is worth +0.04 too.

**The shop's 24 hours fit a choice made again an hour later, not a permanent one.** At today's rate 2nd Degree Searing would be worth 0.95 over 24 h and lead the list. But each Knowledge level costs 1.5x the last, so doubled EXP is a fixed lead of under two levels a **Tier**: 0.15 after a day, 0.17 after 7 and 0.17 after 30.

**The Cook tier is held** because a Tier up is not a sure gain. ADR 0050's bench gave 0-9 %, and ADR 0052's gave Tier 35 less than Tier 34 with a big cap (1.32x against 1.41x).

## Measured

`research/doubler-worth/rank.ts` on the throwaway branch `research/doubler-ranking` (8b100c9), on the Saves that ended soaks 10, 11 and 12 and the Sample Save. Scores are in ln units. No **Doubler** was seen working.

| place              | soak 12                            | soaks 10, 11 | Sample Save (no **Cycle summaries**) |
| ------------------ | ---------------------------------- | ------------ | ------------------------------------ |
| 1                  | Wholesale Pricing 0.58             | same         | Wholesale Pricing 0.56               |
| 2                  | Hourly Wage Meter 0.43             | same         | Fastburn Fuel V 0.54                 |
| 3                  | Sasaphrax Saffron 0.41             | same         | Hourly Wage Meter 0.43               |
| 4                  | Bottomless Shakers 0.29            | same         | Customer Surcharge III 0.34          |
| 5                  | Customer Surcharge III 0.26        | same         | Sasaphrax Saffron 0.32               |
| 6                  | Sushi Tier Vision 0.24             | same         | Sushi Tier Vision 0.24               |
| locked by Research | No Tax on Tips 0.53, after place 1 | same         | No Tax on Tips 0.38, after place 3   |

- **Greedy is the best set.** For 2, 3 and 4 **Doublers** every set of open rows was scored, on all four Saves. Greedy found the best one each time.
- **How long Auto plays hardly matters.** At 6.5 hours a day instead of 24 only the Searing rows move, 0.171 to 0.159. With no **Cycle summaries** 2nd Degree Searing falls to 0.02, and the six places stay.
- **The unseen payout is the only thing that would reorder the top.** With it Sasaphrax Saffron would score 0.43-0.55 (#378) and could pass Hourly Wage Meter.
- **Time:** scoring all rows and six places took 32-52 ms. That is at ADR 0014's 50 ms, so it runs in a worker.

## Considered Options

- **The shop's score.** Rejected: it puts 2nd Degree Searing (0.95) and Fastburn Fuel V (0.64) first, because it leaves out rising Knowledge prices and **Auto**'s real **Progress**.
- **Bucks per hour, plus what a week of buying adds.** Rejected, see Why. It is the one choice that changes first place, so the **Advisor** says how Wholesale Pricing is counted.
- **Count the tier-up payout.** Rejected until it is seen on the game. A placement made on a misread of the code could not be undone.
- **Every row at its level now.** Rejected: an **Upgrade** opened minutes ago scores near 0. On the Sample Save Surcharge IV at Lv 1 scores 0.002, and 0.18 at the level minutes of bucks reach.
- **The best set of N by search.** Rejected: the same answer as greedy, and its order would change with N.
- **The community list.** A cross-check only (map #376).

## Consequences

- The **Advisor** shows the ranking (#383), and every row names its gain in the player's own terms (cheaper **Upgrades**, bucks, uses, fuel, Knowledge), not in ln units.
- The scale treats 1 % of buying power like 1 % of **Progress**, as ADR 0013 does. A week of buying turned 1.79x buying power into only about 5 % more bucks and **Progress**, so on a station with few cheap levels left this favours bucks rows over a **Progress** row. On soak 12 no **Progress** row scores over 1 %, so nothing hangs on it there.
- The first **Doubler** the account owns is the first live check. If the payout of a doubled Sasaphrax Saffron is seen, it joins the score.
