# Alchemy: cauldrons, liquids, Pay 2 Win, sigils and who works where in the Save

Research for wayfinder ticket #634 (map #632). Raw material for `docs/game-data/alchemy.md`. The other half (bubbles, Particle upgrades, prisma bubbles, vials) is #633, on `research/alchemy-bubbles-save-and-formulas`.

## Sources and confidence

- **N.js** of the installed Steam game, md5 `48f9e379c345e799b2f119a39b58f375`, `app.asar` of 2026-12-20, read 2026-12-25. Named places: `_customBlock_CauldronStats`, `_customBlock_cauldronp2wbonuses`, `_event_002sec` (progress), `_customEvent_decant` (spending progress), `_event_released` (who works where), `_event_6` (the fourth tab, sigil tiers), `_event_coinshopP2w3` (Pay 2 Win), `_customEvent_sigiluse`, `_customBlock_Labb`, `CustomLists.SigilDesc`, `CustomLists.CauldronP2Wbonuses`.
- **ITB**: IdleonToolbox at commit `e0840eadb4`, `parsers/world-2/alchemy.ts`. Facts only. It reads the same code, so agreement is a second reading, not a measurement.
- **Sample Save**: `docs/game-data/sample-save.json`.

Everything is **game code** unless a line says otherwise. **Nothing was checked in the running game.** `OLA[n]` is `OptLacc[n]`. All indexes count from 0. `lv` is a level.

## Short answer

1. **Progress runs by itself, open or closed; spending it takes clicks.** Cauldron progress, liquids, sigil charge and Alchemy EXP all grow with time, offline time included.
2. **A sigil's tier rises only while the fourth Alchemy tab is open.** The check sits in the code that draws that tab. A full sigil waits there until someone looks. So a Script has to open the tab, but not click.
3. **Each character does one Alchemy job at a time**, next to whatever it does elsewhere. Moving one is free, instant and loses nothing.
4. **Who charges a sigil does not matter**: every character adds the same amount. Up to 4 on one sigil.
5. **Nothing here is daily** except vial attempts and most of the liquid shop's prices.
6. **Pay 2 Win is paid in coins**, has caps, and is cheap except "Player", which has a cap that moves with the best Alchemy level.

## Save fields

| Field | Holds | Confidence |
| --- | --- | --- |
| `CauldronInfo[5][0..3]` | Brewing progress of each cauldron, waiting to be spent | game code; Sample Save |
| `CauldronInfo[6][0..3]` | Liquid owned. Starts as -1 for liquids 2 to 4 | game code; Sample Save |
| `CauldronInfo[7][0..3]` | Page of five bubbles each cauldron shows, 0 to 6. Kept in the Save | game code; Sample Save |
| `CauldronInfo[7][4]` | Made with the row; no use found | unknown |
| `CauldronInfo[8]` | Always empty in the Save: the game moves it to the two keys below when it saves | game code; Sample Save |
| `CauldUpgLVs[4c + u]` | Level of upgrade `u` of cauldron `c`. `c` 0 to 3 are the cauldrons, 4 to 7 the liquids | game code; ITB |
| `CauldUpgXPs[4c + u]` | Progress of that upgrade towards its next level | game code; ITB |
| `CauldronInfo[9]` | Four zeros; made, never read | game code |
| `CauldronInfo[10][i]` | Times liquid shop item `i` was bought (since the reset, for those that reset) | game code |
| `CauldronP2W[0][3c + u]` | Pay 2 Win levels of cauldron `c`: 0 Speed, 1 New Bubble, 2 Boost Req | game code; ITB |
| `CauldronP2W[1][2l + u]` | Pay 2 Win levels of liquid `l`: 0 Regen, 1 Capacity. -1 while locked | game code; ITB |
| `CauldronP2W[2][0..1]` | Vials: 0 Attempts, 1 RNG | game code; ITB |
| `CauldronP2W[3][0..1]` | Player: 0 Alchemy speed, 1 extra EXP | game code; ITB |
| `CauldronP2W[4][2s]`, `[2s + 1]` | Sigil `s`: charge, and tier -1 to 4 | game code; ITB |
| `CauldronP2W[5][0]`, `[1]` | Vial attempts left today; the most of a day, worked out when the game loads | game code |
| `CauldronJobs0[j][slot]` | The character number in a slot of job `j`, -1 when empty. 0 to 3 cauldrons, 4 to 7 liquids; 8 slots each | game code |
| `CauldronJobs1[character]` | That character's job. See [Who works where](#who-works-where) | game code; ITB |
| `CauldronBubbles[character][0..2]` | Active bubbles the character has equipped, as cauldron letter and index (`a2`), else 0 | game code |
| `OLA[32]` | Four characters, one for each cauldron: `1` is an Ivory cauldron | game code |
| `OLA[34]` | Other than 0 blocks purchases and brewing clicks with a message | game code |
| `OLA[123]` | Dragonic liquid cauldrons owned, in order | game code; the name is from ITB |
| `OLA[371 + 2l]`, `[372 + 2l]` | The best Cap and Rate level liquid `l` ever had. Opening Alchemy sets a lower level back up to it | game code |
| `OLA[409]` | Sigil skips owned: [24 hours at once](#skips) | game code |
| `GemItemsPurchased[105]`, `[106]`, `[110]` | Ivory cauldrons, Bleach liquid cauldrons (in order), Sigil Supercharge | game code |
| `Dream[5]` | Equinox upgrade that turns liquid over the cap into upgrade progress | game code |
| `TimeAway.Cauldron` | Up to when Alchemy's time has been counted | game code |

`CauldronP2W`, `CauldronJobs0`, `CauldronJobs1`, `CauldUpgLVs` and `CauldUpgXPs` are blank in the Sample Save.

## Cauldrons

### Progress

Each cauldron collects `CauldronInfo[5][c]` per hour:

`sum of the brew speeds of its characters x (1 + Speed upgrade / 100) x (1 + colour's Brew vial / 100) x (1 + Pay 2 Win Speed / 100) x 1.5 if Ivory`

**Without a character on it a cauldron stands still.** The progress has no limit and can be saved up.

A click on the brew button takes one full bar. The bar's size depends on how many bubbles `n` of that cauldron are found: `1 + (3 (n - 3))^2.2 x 1.3^(n - 3)` from 5 bubbles on (0.01, 0.15, 0.75, 5 and 20 before that).

| n | 5 | 10 | 20 | 30 | 33 | 35 |
| --- | --- | --- | --- | --- | --- | --- |
| Bar | 88 | 5,088 | 494,000 | 18.8M | 52.2M | 101.7M |

`n` counts every place of the row that is not 0, so also the places after the 35 bubbles of the table.

### What a bar buys

The brewing panel has two sides, and the player picks one:

- **New bubble** (the side it opens on): a chance to find the cauldron's next bubble, at level 1. The bar is gone either way.
  `139 x 0.73^(n + 1) / max(0.1 n + 1, 1) % x Luck x Pay 2 Win New Bubble x (1 + talent 492 of the character being played) x 1.5 if Ivory`.
  Before those factors: 14% at 5 bubbles, 2.2% at 10, 0.06% at 20, 0.002% at 30.
  **No check that a bubble is left**: once all are found, a click there still takes the bar, and at a hit writes a 1 past the table.
- **Boost**: the whole bar goes into the upgrade that is picked. With none picked the click does nothing.

| Upgrade | Gives | Highest level |
| --- | --- | --- |
| 0 Speed | +5% brew speed a level | 170 |
| 1 Luck | new-bubble chance x `1 + 0.05 lv` | 170 |
| 2 Cost | bubble materials cheaper by `90 lv / (lv + 100)` % (56.7% at 170) | 170 |
| 3 Extra | `2 lv` % chance of one more level each time a boost levels; past 100% it is certain, and the rest is the chance of the next | 170 |

From `lv - 1` to `lv` takes `1 + 2 x (1.5 lv)^1.6 x 1.073^lv x d`, with `d = max(0.05, 1 - Pay 2 Win Boost Req / 100)`: 5 for the first level, 67,782 for the 50th, 7.0M for the 100th, 2.26B for the 170th at `d = 1`; 29.1B for all of them without Extra. One bar can give up to 25 level-ups; what is left over stays as progress.

### No bubble is chosen for brewing

Nothing brews for one certain bubble. Choosing an **active** bubble for a character is another thing: a click on the character next to the bubble's panel writes `CauldronBubbles`.

## Liquids

**Open** by the best Alchemy level of the account: liquid 1 always, 2 at 20, 3 at 35, 4 at 80. The Pay 2 Win levels of a new liquid stay -1 until the fourth tab is opened once.

**Rate per hour**, with or without a character:

`t x (1 + (Rate upgrade + Pay 2 Win Regen + vial LiquidRegen) / 100) x (1 + (brewers + stamp LiquidSpd + Salt Lick 5 + sigil 20 + vault 38) / 100) x (1 - 7.5 (v - 1) / 100) x (1 + vote 12 / 100)`

- `t` is 1, or 1.5 for a Bleach cauldron, or 1.95 when Dragonic too.
- `brewers` is `(2 (Alchemy level + 2))^0.65` for each character on it: a percentage, from the Alchemy level only.
- `v` is lab bonus 6, Viaduct of the Gods: 5 when active, which makes the rate x0.7 and the cap x5.
- The Rate upgrade and Pay 2 Win Regen of **liquid 4 count only from best level 120**, though the liquid opens at 80. For liquids 2 and 3 the two agree.

**Cap**: `(1 + tank + (meal + 5 x Rift skill bonus) / 100) x v x (10 + Cap upgrade + Pay 2 Win Capacity + vial (liquids 1 to 3) + LqdCap bubble x (total Alchemy level of the account / 25)^0.3 + stamp LiquidCap + ceil(arcade 7))`. `tank` is 0.5 + Salt Lick 5 for Bleach, 2 + Salt Lick 5 for both, 1 for Dragonic alone.

**A full liquid is lost time.** Past the cap nothing is kept, but with `Dream[5]` 9% x its level of the overflow goes to Cap or Rate, one of the two at random.

**What spends them**: bubbles, vials, the liquid shop, and the liquid's own two upgrades. Those take **one liquid a click** into the upgrade that is picked:

| Upgrade | Gives | Highest level |
| --- | --- | --- |
| 2 Cap | +1 capacity a level, before the factors | none found |
| 3 Rate | +2% a level | none found |

(Places 0 and 1 of a liquid are not used.) From `lv - 1` to `lv` takes `1.6 + (1.25 lv)^1.8` liquid: 3, 1,709 for the 50th, 5,950 for the 100th; 215,550 for the first hundred. Pay 2 Win and Extra do not help here.

### Liquid shop

Price: `base x r^bought`, in the liquid named. "Daily" sets the count back to 0 at the daily reset.

| i | Item | Price | r | Daily |
| --- | --- | --- | --- | --- |
| 0 | Mediocre Obols | 10 L1 | 2.2 | yes |
| 1 | Weak Upg Stone | 5 L1 | 2.1 | yes |
| 2 | Distilled Water | 1 L1 | 1.37 | yes |
| 3 | One Measly Gem | 5 L1 | 7.5 | yes |
| 4 | Star Book | 50 L1 | 1.3 | yes |
| 5 | Exp Balloon | 15 L1 | 2.8 | yes |
| 6 | Small Donation (gives nothing) | 1 L1 | 2 | no |
| 7 | Decent Obols | 20 L1 + 3 L2 | 2.5 | yes |
| 8 | Talent Point (2nd tab) | 3 L1 + 1 L2 | 1.3 | no |
| 9 | Grand Obols | 5 L2 + 3 L3 | 2.2 | yes |
| 10 | Bargain Tag | 1 L2 + 1 L3 | 1.19 | yes |
| 11 | Dense Water | 1 L3 | 1.37 | yes |
| 12 | A Pair of Gems | 5 L3 | 10.5 | yes |
| 13 to 15 | Empty Space (gives nothing) | 1, 10, 1 L3 | 1 | yes |
| 16 | Luminous Shell | 100,000 L4 | 3.7 | no |
| 17 | Talent Point (3rd tab) | 3 L3 | 1.27 | no |

## Pay 2 Win

Paid in **coins**. One click, one level. Nothing resets and nothing can be taken back.

| Upgrade | Gives at `lv` | Highest | Price of the next level | Last level | All levels |
| --- | --- | --- | --- | --- | --- |
| Cauldron Speed (each) | `0.1 lv (lv - 1) + 3.2 lv` % brew speed | 150 (+2,715%) | `2500 x (1.15 - 0.117 lv/(100+lv))^lv` | 238M | 4.5B |
| Cauldron New Bubble (each) | chance x `1 + 2.5 lv/(100+lv)` | 125 (x2.39) | `3200 x (1.18 - 0.145 lv/(100+lv))^lv` | 421M | 6.5B |
| Cauldron Boost Req (each) | `70 lv/(100+lv)` % less progress for a boost | 100 (35%) | `3750 x (1.2 - 0.14 lv/(100+lv))^lv` | 695M | 7.6B |
| Liquid Regen (each) | `400 lv/(100+lv)` % | 100 (200%) | `2500 x (1.19 - 0.135 lv/(100+lv))^lv` | 240M | 2.8B |
| Liquid Capacity (each) | +1 a level | 80 | `3500 x (1.2 - 0.13 lv/(100+lv))^lv` | 131M | 1.3B |
| Vial Attempts | +1 attempt a day (from the next reset) | 15 | `10000 x 2^lv` | 164M | 328M |
| Vial RNG | `700 lv/(30+lv)` % | 45 (420%) | `5000 x 1.25^lv` | 92M | 459M |
| Player Alchemy speed | `35 lv/(100+lv)`, used in brew speed | best Alchemy level | `4000 x (1.15 - 0.1 lv/(100+lv))^lv` | 1.0e13 at 300 | 1.9e14 to 300 |
| Player Extra EXP | `0.05 lv (lv - 1) + 1.1 lv` %, part of Alchemy EXP | best Alchemy level | `6000 x (1.15 - 0.09 lv/(100+lv))^lv` | 1.2e14 at 300 | 1.9e15 to 300 |

The highest levels of all but "Player" together cost about 91 billion coins (four of each cauldron and liquid upgrade).

## Sigils

**Charge** goes up per hour, for each character on the sigil, by

`(1 + (achievement 112 + sigil 12 Pea Pod + 20 x GemItemsPurchased[110] + vial SigSpd + stamp SigilCharge) / 100) x (1 + Summoning win 7) x (1 + sushi RoG 41) x (1 + arcade 43) x (1 + vial 6turtle) x (1 + vote 17) x (1 + palette 20) x (1 + legend talent 31)` (each as a percentage).

So 1 an hour with nothing. **No part of it depends on the character.**

It needs:

- **Lab bonus 12, Sigils of Olden Alchemy, connected** (`MainframeBonus(12)`). Without it nothing charges, and the tab warns.
- Talent 490's alchemy buff (Cranium Cooking) not running: the time it adds is not given to sigils, and charging pauses until the buff ends.
- One of the first 11 characters. The game's loop runs over numbers 0 to 10; ITB says it stops at 9. **This account has 11 characters, so the 11th is worth one look in the game.**

**Tiers**

| Tier | Means | Needs | Opened by |
| --- | --- | --- | --- |
| -1 | Not found | - | The sigil before it at tier 0 or more (sigil 0: nothing) |
| 0 | Unlocked | Charge of column 0, which is then **taken off** | - |
| 1 | Boosted | Charge of column 1 | - |
| 2 | Jade | Charge of column 2 | Jade Emporium bonus 31, Ionized Sigils (`Ninja[102][9]`) |
| 3 | Ethereal | Charge of column 3 | `Spelunk[0][6] >= 1` |
| 4 | Eclectic | Charge of column 4 | Research square 128 and `Spelunk[0][6] >= 1` |

**From tier 0 on the charge is never taken off**, so columns 1 to 4 are totals: tier 2 of Big Muscle takes 50,000 in all, not 50,100. Charge over a tier that is not opened yet is kept and counts later. A sigil at tier 4 can still be charged, for nothing.

**The tier changes only while the fourth tab is drawn**, one tier a frame. The bonus is read from the tier, so it waits too. The bonus is `value x (1 + Sailing artifact 16) x (1 + Meritocracy 21 / 100)`.

| s | Sigil | Bonus | 0 | 1 | 2 | 3 | 4 | Value at 0, 1, 2, 3, 4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | Big Muscle | base STR | 2 | 100 | 50K | 250K | 10M | 10, 20, 40, 100, 200 |
| 1 | Pumped Kicks | base AGI | 3 | 150 | 60K | 300K | 20M | 10, 20, 40, 100, 200 |
| 2 | Odd Litearture | base WIS | 5 | 200 | 70K | 400K | 30M | 10, 20, 40, 100, 200 |
| 3 | Good Fortune | base LUK | 8 | 300 | 90K | 500K | 50M | 10, 20, 40, 100, 200 |
| 4 | Plunging Sword | base damage | 15 | 700 | 100K | 600K | 60M | 75, 225, 1000, 5000, 10000 |
| 5 | Wizardly Hat | mana regeneration % | 24 | 1,250 | 130K | 700K | 100M | 10, 20, 30, 50, 60 |
| 6 | Envelope Pile | stamp max level cost -% | 60 | 2,500 | 160K | 1M | 250M | 12, 25, 40, 65, 75 |
| 7 | Shiny Beacon | first kills a day spawn a Crystal Mob | 120 | 4,000 | 200K | 1.4M | 70M | 1, 2, 5, 10, 12 |
| 8 | Metal Exterior | Class EXP % | 250 | 7,000 | 240K | 1.7M | 200M | 6, 12, 20, 50, 70 |
| 9 | Two Starz | star talent points | 500 | 10,000 | 280K | 2.2M | 300M | 10, 25, 45, 100, 125 |
| 10 | Pipe Gauge | refinery speed % | 700 | 12,000 | 320K | 2.6M | 600M | 10, 20, 30, 60, 75 |
| 11 | Trove | drop rate % | 1,300 | 14,000 | 400K | 3M | 1.25B | 10, 20, 30, 100, 150 |
| 12 | Pea Pod | sigil charge % | 2,100 | 15,000 | 420K | 3.5M | 2.5B | 25, 50, 100, 450, 600 |
| 13 | Tuft Of Hair | movement speed %, under 175% | 3,000 | 25,000 | 450K | 4.3M | 6B | 3, 6, 10, 15, 20 |
| 14 | Emoji Veggie | golden food % | 4,500 | 33,000 | 480K | 5.5M | 12B | 10, 25, 40, 60, 80 |
| 15 | VIP Parchment | library VIP % | 6,300 | 42,000 | 520K | 6.7M | 25B | 10, 25, 50, 100, 150 |
| 16 | Dream Catcher | skill AFK gains % | 7,000 | 50,000 | 560K | 8.2M | 40B | 1, 2, 4, 10, 15 |
| 17 | Duster Studs | weapon power | 8,000 | 60,000 | 600K | 10M | 60B | 3, 7, 15, 25, 40 |
| 18 | Garlic Glove | kitchen upgrade cost -% | 9,000 | 70,000 | 650K | 12M | 100B | 15, 35, 60, 90, 95 |
| 19 | Lab Tesstube | Lab EXP % | 12,000 | 80,000 | 700K | 14M | 200B | 8, 20, 35, 70, 100 |
| 20 | Peculiar Vial | liquid rate % | 17,000 | 120,000 | 750K | 15M | 350B | 15, 25, 35, 50, 65 |
| 21 | Loot Pile | sailing chest treasure % | 23,000 | 160,000 | 900K | 16M | 500B | 10, 20, 30, 60, 100 |
| 22 | Div Spiral | Divinity EXP % | 26,000 | 200,000 | 1.2M | 17M | 700B | 10, 30, 50, 100, 150 |
| 23 | Cool Coin | Jade Coin % | 30,000 | 250,000 | 2M | 20M | 1T | 20, 50, 100, 250, 400 |

Each sigil at tier 3 or more also adds 0.2 to the prisma multiplier (#633), and each at tier 4 adds true damage through Research square 127.

### Skips

`OLA[409]` counts sigil skips, found while Spelunking. The button on the fourth tab uses one: it adds 86,400 seconds, a whole day, to **all** Alchemy progress at once: cauldrons, liquids, sigils and EXP. It takes a skip only with lab bonus 12 connected and Cranium Cooking off. Liquids past their cap are lost in it.

## Who works where

`CauldronJobs1[character]`:

| Number | Job |
| --- | --- |
| -1 | None |
| 0 to 3 | Cauldron Power, Quicc, High-IQ, Kazam |
| 4 to 7 | Liquid 1 to 4 |
| `100 + s + slot / 10`, slot 1 to 4 | Sigil `s`: `112.3` is Pea Pod, third place |

For jobs 0 to 7 the same fact stands a second time in `CauldronJobs0[job][slot]`; sigils are only in `CauldronJobs1`. The cauldron and liquid work is counted from `CauldronJobs0`, sigils and EXP from `CauldronJobs1`.

- **Places**: a cauldron 2, or 4 when Ivory. A liquid 2, or 3 with its Bleach cauldron. A sigil 4.
- **One job each.** The click that gives a new job takes the old one away. A job in Alchemy does not touch what the character does elsewhere: the code reads neither its AFK target nor its map.
- **Moving costs nothing**, and what was brewed stays with the cauldron or the sigil.
- To a full cauldron or liquid the click does nothing. On the fourth tab a sigil must be picked first; then a click on a character sends it there, and a second click takes it off.
- The character list shows 6 at a time. For 11 characters the second page is needed.

### Brew speed of a character

`round(level^0.8) x (1 + (stamp AlchSpd + guild 5 + bubble BrewSpd + post office BrewSpeed) / 100) x (1 + X / 100) x (1 + companion 46 / 100)`

`X = Pay 2 Win Alchemy speed x level x (1 + WIS part / 0.6) x (1 + talent 491 / 100)`

`level` is the character's Alchemy level. For the character being played, `TownProdSpeedPCT` (talent 269 and a star sign) is added to talent 491, and its WIS is the current one; for the others the WIS is the one last saved. So the same character counts a little differently when it is played.

This is used in full on a cauldron. On a **liquid** only `(2 (level + 2))^0.65` % counts, and on a **sigil** nothing of it.

### Alchemy EXP

Per hour: `15 x Alchemy EXP multiplier x brew speed`, and **twice that on a liquid or a sigil**. The brew speed is the full one for every job. A character without a job gets none. The multiplier is that of the character being played, for all of them.

Alchemy levels raise brew speed, the liquids' cap (the total of all), the highest "Player" Pay 2 Win levels and the liquids that are open (the best one).

Talent 493 gives its EXP bonus to characters **with the same number** in `CauldronJobs1`. The sigil numbers carry the slot, so two characters on one sigil never share it. The code reads it as part of the EXP multiplier.

## What happens by itself

| By itself | On opening the tab | Needs a click |
| --- | --- | --- |
| Cauldron progress, liquids, sigil charge, Alchemy EXP | Sigil tiers (fourth tab) | Bars into New Bubble or Boost |
| Vial attempts refill (daily) | A new liquid's Pay 2 Win levels (fourth tab) | Liquid into Cap or Rate |
| Liquid shop prices fall back (daily) | Best Cap and Rate levels put back (any tab) | Pay 2 Win, the shop, skips, moving characters |

Time is counted every 15 seconds in the game, every 0.2 seconds with the Alchemy window open, and in one piece after a start or a character change (`TimeAway.Cauldron`), with no limit found on how long. The offline piece is worked out with the assignments, caps and rates of the moment the game comes back.

## On the screen (leads for #636)

Game coordinates; `P` is the corner of the panel that follows the selected cauldron.

- Tabs: x 2 to 329, y 11 to 56, 83 wide each: 0 cauldrons, 1 liquids, 2 vials, 3 Pay 2 Win and sigils. Close: 700 to 777, 10 to 52.
- Brew button: `P` + 257 to 329, 161 to 202. New Bubble and Boost: `P` + 243 to 335, 100 to 146, left and right half. The four upgrades: `P` + 17 to 241, 112 to 194, two by two.
- Holding the brew button repeats it, faster and faster: for a liquid several times a frame in the end. **A held button on a liquid can empty it.**
- Characters: 793 to 952, from 14, 69 each, 6 a page; page arrows at 788 to 960, 426 to 464, split at 872.
- Sigils: 18 to 516, 334 to 412, 42 each, 12 a row. Skip: 465 to 514, 418 to 444 (drawn only when no sigil is picked, but it reacts whenever the fourth tab takes clicks).
- Pay 2 Win upgrade buttons: cauldrons 240 to 327, liquids 508 to 595, vials 684 to 771, all y 235 to 281; player 677 to 764, 395 to 441. What to upgrade is picked above each first.
- A click that hits a worker's picture in a cauldron's or liquid's panel takes that character off.

## Our code against this

- `src/parsers/alchemy.ts` reads `CauldronP2W[4]` for the prisma bonus only: tier 3 or more, at 0.2 each. That is right.
- Nothing reads the rest: jobs, progress, liquids, caps, Pay 2 Win, skips.

## Not known

- **The account's own values**, blank in the Sample Save: `CauldronP2W`, `CauldronJobs0`, `CauldronJobs1`, `CauldronBubbles`, `CauldUpgLVs`, `CauldUpgXPs`, `OLA[32]`, `[123]`, `[371]` to `[378]`, `[409]`, `GemItemsPurchased[105]`, `[106]`, `[110]`. A current Save has them.
- Whether the 11th character charges sigils in the running game.
- Whether the sigil tiers really wait for the tab. The code says so; one look at a full sigil would prove it.
- How far apart the offline count and reality are when a liquid fills up halfway.
