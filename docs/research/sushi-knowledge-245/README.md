# Sushi Station Knowledge: what it gives, how its EXP is earned, and what feeds it

Research for wayfinder ticket #245 (map #205). Source: the game's own code in the installed Steam
`app.asar` (build of 2026-12-19, read-only, never committed): `_customBlock_SushiStuff` and the station's
event handler (`_customEvent_sushistuff`) in `N.js`, plus the game's data lists `Research[33..35]`.
Numbers "on this Save" come from the Sushi Station part of the supervisor's Save captured for #223
(`docs/research/sushi-top-tier-223/sushi-save.json` on `research/sushi-top-tier-223`). No live input.

Tiers are 0-based in code (`t = 0` is Tier 1); the text below says "Tier N" for the 1-based Tier.

## What Knowledge gives

Each Tier `t` has a Knowledge level `L_t = Sushi[7][t]` and banked EXP `Sushi[6][t]`. Its bonus is

```
KS(t) = value[cat(t)] * L_t * min(2, 1 + Sushi[5][t]) * (1 + t/30)          (KnowledgeBonusSpecific)
```

so a Perfecto Tier gives double, and higher Tiers give up to 3.1x more per level. A category total
`K[c]` (`KnowledgeBonusTOT`) is the sum of `KS(t)` over the Tiers of category `c`. `cat(t)` is
`Research[33][t]`, a list of 59 entries; Tiers 60-64 are missing from it and fall to category 0.

| Cat | Text (`Research[34]`) | Value per level (`Research[35]`) | Read by | Tiers (1-based) |
|---|---|---|---|---|
| 0 | +% more Bucks | 20 | `CurrencyMulti`: x`(1 + K0/100)` on all bucks | 1, 4, 8, 12, 18, 25, 33, 60-64 |
| 1 | +% bonus Knowledge EXP | 2 | `KnowledgeXP_multi`: x`(1 + K1/100)` on all EXP | 2, 7, 13, 23, 31, 41 |
| 2 | +% chance +1 Tier on Cook | 0.1 | `BonusCookTierPCT` = Quality Freshness + K2 | 3, 5, 9, 15, 21, 27, 36, 45 |
| 3 | x higher Fuel Capacity | 10 | `FuelCap`: `(200 + K3) * ...` | 6, 11, 17, 20, 29, 40, 49, 55 |
| 4 | +% faster Fuel generation | 3 | `FuelGen`: x`(1 + K4/100)` | 10, 16, 24, 34, 43 |
| 5 | +% free Shaker use | 0.05 | `FreeShaker` (cap 60%) | 14, 22, 30, 38, 47, 56, 59 |
| 6 | +% cheaper upgrades | 1 | `UpgCost`: `/(1 + K6/100)` | 19, 26, 32, 39, 51 |
| 7 | x faster Fuel generation | 2 | `FuelGen`: x`(1 + KS/100)` for Tiers 28, 37 and 46 **each**; Tier 58's is never read | 28, 37, 46, 58 |
| 8 | +% bigger Slot (Plate) effects | 0.2 | `SlotEffect` base `1 + K8/100` (Hot, Cold, Milktoast) | 35, 42, 48, 53, 57 |
| 9 | +% bigger Fireplace effects | 0.2 | `FireplaceEffect` base `(1 + K9/100) * (1 + sparks)` | 44, 52 |
| 10 | x higher Perfecto chance | 100 | `PerfectOdds`: x`(1 + K10/100)` | 50, 54 |

`KnowledgeBonusTOT(7)` is never called anywhere in `N.js`, so Tier 58's "x faster Fuel generation" does
nothing in this build (game code).

On this Save the totals are large: bucks +8,687% (x88), Knowledge EXP +617%, fuel cap +3,876 on a base of
200, fuel generation +860% and x8.8 from Tiers 28, 37 and 46, Perfecto chance x95. Knowledge is one of
the biggest multipliers on the station.

## How EXP becomes levels

```
EXP for the next level = (3 + L + L^1.5) * 1.5^max(0, L - 2)          (KnowledgeXP_req)
```

The curve is the same for every Tier and grows about 1.5x per level (Lv 5: 65, Lv 9: 666, Lv 16: 24k,
Lv 22: 426k). **Banked EXP turns into levels only while the station's BONUS tab is open**: every 10 game
frames, each Tier whose banked EXP covers its next level gains one level (no click). With the tab closed,
EXP only piles up. The BONUS tab shows a red "LEVEL UP" badge on such a Tier (#209, `06-bonus-tab.png`).
Wind chains, in turn, only advance while the SUSHI tab is open.

## How EXP is earned

Nothing is earned before **Seared Knowledge** (upgrade id 13) is bought; Plates are the exception.

**Every creation.** The game's tier-up path (the `i` event) runs for each Merge target, each Wind lift,
each Cook and each Salt lift. Each one gives the sushi's **new** Tier (after any Copper or Cook bonus):

```
EXP per creation = (1 + Q(37)/10) * (1 + Q(38)/100) * (1 + Lithium(col)) * (1 + K1/100)
Lithium(col)     = FireplaceEffect base, if the Fire under the sushi's column is Lithium (pink), else 0
```

`Q(37)` is 2nd Degree Searing and `Q(38)` 3rd Degree Searing. EXP is flat per creation, whatever the
Tier. It depends on the column where the sushi lands: the Merge **target**, the lifted sushi's own place,
the Slot that was cooked into. On this Save one creation gives 98 EXP, or 216 in a Lithium column (x2.19).

- **Wind chains**: each lift is a creation of its own, so one Merge with a chain of `n` lifts gives EXP to
  `n + 1` sushi, spread over several Tiers. The supervisor's reading is right.
- **Salt**: each lifted piece is a creation.
- **Cook**: the cooked sushi is a creation of the Cook tier (or +1).

**Plates, once a day.** In the game's daily reset (the same one that adds Shaker uses), for every Slot that
holds a sushi:

- **Cold** (`Sushi[1] = 2`): `0.2 * slotBase * multi(pos)` EXP to **every Tier below** the sushi on it;
- **Milktoast** (`Sushi[1] = 3`): `1 * slotBase * multi(pos)` EXP to the sushi's own Tier;
- `slotBase = 1 + K8/100`, and `multi(pos) = (1 + Q(38)/100) * (1 + Lithium(col)) * (1 + K1/100)`. There is
  no 2nd Degree Searing term, and Seared Knowledge is not needed.

On this Save a Milktoast Plate gives 11 EXP a day (24 in a Lithium column), and a Cold Plate gives 2.2
(4.9) a day to each lower Tier. One creation gives as much as 9 days of a Milktoast Plate. Plates matter only
for Tiers that are almost never created.

## Spread evenly, or focus one Tier?

A level's bonus is a fixed step (`value * Perfecto * (1 + t/30)`), but its price grows 1.5x per level, and
the curve is the same for every Tier. So one EXP is worth most on the Tier whose next level is cheapest for
its bonus: the lowest-levelled Tiers of the useful categories. **Spreading pays, and focus does not.** The
target is even levels weighted by category value, not even EXP.

Auto cannot move EXP from one Tier to another, because the game gives it to whatever Tier is created. What
Auto can choose is where the creations land (Lithium columns), whether banked EXP is turned into levels
(the BONUS tab), and how much EXP comes in (the Searing upgrades, Lithium Firelighter).

**One EXP's worth on this Save.** The worth is the next level's gain in `ln(bucks per hour) + ln(Progress per
hour)` through the formulas above, divided by that level's EXP. Fuel cap is counted through the Cook-tier
rule (`ln 1.09 / ln 1.83` of `Δln cap`). Categories 1, 5 and 10, and Tier 58, are counted as 0.

| Tier | Cat | Lv | Gain per level | Worth per EXP |
|---|---|---|---|---|
| 63 | bucks | 5 | 0.70% | 1.1e-4 |
| 62 | bucks | 7 | 0.69% | 3.2e-5 |
| 61 | bucks | 8 | 0.68% | 1.8e-5 |
| 60 | bucks | 9 | 0.67% | 1.0e-5 |
| 28 | x fuel gen | 17 | 3.3% | 8.3e-7 |
| 24 | fuel gen | 16 | 1.1% | 4.5e-7 |
| 25 | bucks | 16 | 0.82% | 3.4e-7 |
| 1 | bucks | 15 | 0.45% | 3.1e-7 |

The top Tiers 60-63 are worth 30 to 350 times more per EXP than any other. Their levels are low because they
are rarely created: Wind lifts stop at Tier 58 here, and a new top sushi is a Merge days apart (#223).

**The Cook tier stays as ADR 0010 has it.** Cooking one Tier lower gives three creations per unit of material
instead of one (two Cooks and one Merge), for about 9% more fuel. At the live Cook tier (Tier 36, 1.5e10 fuel
a Cook), Tier 35's next level needs 426k EXP (4,300 creations) and adds 0.24% to Plate effects. The 9% fuel
loss outweighs that unless the account makes tens of thousands of Cooks a day.

## Facts for the build

- Pending levels for Tier `t`: `Sushi[6][t] >= KnowledgeXP_req(Sushi[7][t])`. All of them are taken while the
  BONUS tab is open; a Tier with `k` levels pending needs `k` passes of 10 frames.
- The Knowledge upgrades are Seared Knowledge (id 13, position 15: no EXP without it), 2nd Degree Searing
  (id 37, position 31: base EXP `1 + Q/10`), 3rd Degree Searing (id 38, position 43: x`(1 + Q/100)`),
  Lithium Firelighter (id 26, position 39: pink Fires), Cold Slot (id 15) and Milktoast Slot (id 16).
- Lithium's EXP multiplier `1 + FireplaceEffect base` is 2x at base and grows with Fire Knowledge and Sparks.
- No pending levels on the #223 Save: the supervisor had opened the BONUS tab.
