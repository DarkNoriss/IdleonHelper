# With the Wind owned, Auto fills the Board before every Burst and Cooks below the highest affordable Tier

_Amended by ADR 0119: a Board the fuel leaves with empty Slots is Merged as it is, and no Burst waits for a later Cycle._

_Amends ADR 0010 (the Cook tier) and ADR 0013 (the Record hold, and its rejected "Cook a lower Tier"). Amended after the second live pass of #244: Cooks per hour count the fuel cap, and upgrades score Progress from the Cooks Auto really makes (see the end)._

Once Heat of the East Wind is owned, under the **Auto** and **Combo record** Priorities:

- **Fill hold.** Every Cycle Cooks into the empty **Slots** and holds its **Bursts** while a **Slot** is empty. On the full **Board** it plays its **Bursts** (Salt right before them, as ADR 0013 says for a held Board), then parks. This replaces the **Record hold**'s forecast as the reason to hold: with the Wind, Auto always holds. Without the Wind the **Record hold** stays as ADR 0013 has it.
- **Cook tier.** `c* - k`, where `c*` is ADR 0010's Tier (the highest at or below the max Cook tier whose cost fits under the fuel cap) and `k` is the largest offset whose Cooks per hour, the fuel generation now divided by the cost of `c* - k` but at most what the cap holds a held Cycle times the held Cycles an hour (see the amendment), stay within the **Cook rate budget** (a named parameter, 120 Cooks per hour). `k` is 0 when `c*` alone is over the budget, and the Cook tier is never below Tier 1. On the Sample Save `k` is 4 (Tier 32, about 107 Cooks an hour). Without the Wind the Cook tier is `c*`, as before. "Let the script pick the Cook tier" off still leaves the player's Tier alone.
- **Next Cycle while holding.** The earlier of fuel covering every empty Slot at the Cook tier and fuel at 90% of the cap (a named parameter), within ADR 0012's 1-60 minutes. A Cook every half minute would otherwise wake a Cycle a minute.
- The objective counts fuel at the Cook tier Auto cooks (ADR 0010's `2^c / cost(c)` with `c = c* - k`).

The numbers are in the research for [Should Auto cook lower Tiers so the Wind lifts them, or fill the Board before a Burst?](https://github.com/DarkNoriss/IdleonHelper/issues/260) (branch `research/sushi-cook-tier-wind`, `docs/research/sushi-cook-tier-wind/`): the real rules module and planner, Auto's Cycle, 6 seeds of 24 h on the Sample Save, a late account (highest Tier 63, 100 Slots) and an early one (30 Slots, max Cook tier 10, Wind just bought). Progress per unit of fuel, against today's rule:

|                                         | Sample | late | early |
| --------------------------------------- | ------ | ---- | ----- |
| today: Cook `c*`, merge as sushi arrive | 1      | 1    | 1     |
| Fill hold, Cook `c*`                    | 45x    | 41x  | 1.24x |
| Fill hold, Cook `c* - 4`                | 290x   | 177x | 3.1x  |

A full **Board** has no gaps to cut a **Wind chain**, so lifts per **Cook** go from 1.3 to 5.1 (Sample) and the chains reach the high Tiers, where nearly all **Progress** is. A lower **Cook tier** fills the **Board** for less fuel, so there are more full-**Board** **Bursts** per unit of fuel. It also pays on its own terms: a Cook `k` Tiers lower is worth `(1.83/2)^k` of a `c*` Cook per unit of fuel and needs about `0.13 k` extra Wind lifts to tie (0.51 at `k = 4`). On a held **Board** it gets 2.2 lifts below `c*` against 0.01 for a `c*` Cook. No policy wastes more than 0.1% of its fuel at the cap, so Progress per hour moves by the same ratios. Held Bursts score Combos of 22,000-33,000 against 3,000 today, so the Combo record rises as a side effect.

## Considered Options

- **Today's rule** (ADR 0010: the highest affordable Tier, merge as sushi arrive). Rejected: 45x less Progress per unit of fuel than the Fill hold alone on the Sample Save, 290x less than the Fill hold with the lower Cook tier.
- **A Cooked staircase** (each Cook one Tier under its left neighbour, down to `c* - 8` or `c* - 16`) and **mixed Tiers within one fill** (`c*, c*, c*-1, c*-2, c*-3`). Rejected: 0.6-1.8x the Fill hold at `c*`, against 1.9-6.4x for a plain `c* - 2` to `c* - 4`. The Parked layout already sorts the **Board** into descending runs every Cycle, so steering single Cooks adds nothing.
- **A lower Cook tier without the Fill hold.** Rejected: better than today (13x at `c* - 4` on the Sample), but 20x short of the same Cook tier held.
- **A fixed offset** (always 4 Tiers lower). Rejected: the depth is set by time on the Game window, and that depends on how many `c*` Cooks the fuel makes an hour. An account making 50 `c*` Cooks an hour would spend the hour cooking at `c* - 4`.
- **Deeper than the budget.** Not the default: Progress per unit of fuel kept rising with every Tier down that was tried (Sample: 3.5e5 bare Cooks per Cook's fuel at `c* - 4`, 7.4e5 at `c* - 6`), but `c* - 6` takes about 360 Cooks and 800 drags an hour, over 20 minutes of the Game window, with every other Queue item waiting. The budget is a named parameter.
- **Lift the Wind cap.** Nothing to decide: the untested cap of 25 is reached only by the Cooked staircases, and their results do not change without it.

## Consequences

- `pickCookTier` takes the Wind and the fuel generation; the Advisor's forecasts, the next-steps lines and the Cycle summary say "Fill hold: N of M Slots" and the Cook tier with its offset and Cooks per hour. ADR 0013's Record hold decision becomes the no-Wind case, and its planned-Combo-vs-record line stays as information.
- About 107 Cooks and 250 drags an hour on the Sample Save, against 10 and 20 today: 6-7 minutes of the Game window an hour, at a Cycle every 10-15 minutes as today.
- Merges wait until the Board is full, so Slot moves wait longer for empty Slots (#218 already defers them), and a new Tier or a Knowledge level comes at the next full Board rather than the next Cycle.
- Push tier is unchanged (it Bursts every Cycle): the study measured Progress, not the time to a new Tier.
- The model left out time per drag, Combo Meter pacing (the Sample has none), Copper, the Shakers, upgrades bought during a session and the Fire rule. Live acceptance checks the Fill hold and the Cook tier on the real Board.

## Amendment: the fuel cap and upgrade scoring (#262, #263)

The second live pass of #244 ran this ADR on a late account. Its cap held 1.52 Cooks of `c*` (Tier 37) and refilled in about 35 s, inside ADR 0012's 1-minute floor. So every held Cycle cooked one sushi: 59 Cooks an hour against the 106 the generation paid for, and about 75% of the fuel went over the cap (into Overtuned). The study above assumed no fuel is lost at the cap ("no policy wastes more than 0.1%"); on that account it was not so.

- **Cooks per hour count the cap** (#262). At a Tier `t`: `min(gen / cost(t), floor(cap / cost(t)) x held Cycles an hour)`. A held Cycle sleeps until the fuel reaches 90% of the cap (1-60 minutes, as above) and itself takes `HELD_CYCLE_SECONDS` (5 s; 4-7 s live). `k` is still the largest offset within the Cook rate budget. On the live account this gives `k = 1`: 2 Cooks of Tier 36 a Cycle, about 110 an hour, where the generation-only count kept `k = 0`. Where the cap holds the hour's Cooks the pick is as before (the Sample Save still gives Tier 32 at 106 an hour). The Advisor's Cook-tier step, the Knowledge rate from Cooks and the Cycle summary use this number, and the step names the cap when it binds.
- **Why not pick `k` to maximize Progress per hour under the cap instead.** Progress per hour is Progress per unit of fuel times the fuel that becomes Cooks. The study measured the first only by simulation, so Auto has no formula for it per Tier; it rose with every Tier down that was tried, about 1.3-1.6x a Tier (the table above, early to Sample). Under the cap the second mostly rises with `k` as well, since more Cooks fit a Cycle. It dips where `floor(cap / cost)` stays put while the cost falls: at worst, from exactly one Cook a Cycle to 1.83 of them, 0.55x the fuel cooked, which one Tier's 1.3-1.6x does not win back. That dip is a known loss of this rule. It lasts until the generation or the cap moves, and avoiding it would need the simulated Progress per fuel inside the pick. So the deepest `k` within the budget stays the rule, and the budget, which is time on the Game window, stays the limit.
- **Upgrades score Progress from the Cooks Auto really makes** (#263, settling the call left open on #261). Progress per hour for the upgrade optimizer is the Cooks per hour above, at the Tier Auto really cooks, each worth `2^c`. Before, it was the fuel generation valued at `c*` (`gen x 2^c* / cost(c*)`). The live pass showed what that cost: Fastburn Fuel I-V were bought while most of their fuel went over the cap, and Fastburn Fuel I seven times at a gain the log showed as 0.000%. Now:
  - fuel generation is worth something only while the generation, not the cap, sets the Cooks per hour; Shake N' Bake's fuel likewise, at most what the cap holds;
  - a fuel-cap row is worth the Cooks it adds a Cycle, or the higher Tier it lets Auto cook;
  - Superior Sushi Skillz is worth something only when it changes the Tier cooked: without the Wind, or with `k = 0` and `c*` set by the max Cook tier. While the Cook rate budget sets the Tier (the Sample Save) or the cap holds `c*` down (the live account), it adds no Progress, and Auto does not buy it for Progress. That is the value it really has there: the same Tier is cooked before and after.
  - A pick whose whole gain would show as 0.000% (under `MIN_PICK_GAIN`, 5e-6) is never bought: the bucks are kept.
- **Left out, as before.** A Cook's worth is its own `2^c`; the Wind lifts it earns on a held Board are not counted. For an upgrade that leaves the Tier cooked alone this cancels in the ratio. For one that moves the Tier cooked by a Tier, the score is off by that Tier's lift worth, once. The fuel that goes over the cap feeds Overtuned, a logarithmic bucks multi; its growth is not valued, as it never was.

## Amendment: the full-Board Burst goes for the record when the forecast says so (#244 pass 3)

The third live pass played the full-Board Burst with Priority Auto's objective, as this ADR said. Its Combo-record term is 0 until the Burst's Combo passes the best, so a plan 8 steps deep cannot see the record and stops once no Wind lift adds Progress: Combo 8197 (39 Merges) where the Fill hold's own forecast, planned Combo score first, was 13701 against a best of 13123. Now, when the Fill hold's forecast beats the record, the first Burst on the full Board is played as ADR 0013's record Burst: Salt first, one Burst, Combo score first. Otherwise, and for the Bursts after it, the Priority's objective stays. This is a departure for the supervisor to confirm: it trades the Progress of the merges Priority Auto would have chosen for the record's permanent bucks multi.

## Amendment: no Cook rate budget by default (#267)

The supervisor, after pass 3: "no limit as default, if auto runs there should be no cycle per minute, if we can do something its good". The Cook rate budget is now a setting of a limited mode ("Limit Auto's time on the Game window", off by default) for a PC the player also uses; there it is 120 Cooks an hour as above, and every rule above holds unchanged (the held-Cycle cap count of #262, the wake at 90% of the cap).

With no budget the Cycle stays in the station for fuel that comes within a minute (ADR 0012's amendment), so fuel waits at the cap only when the Game window cannot keep up. Two things then bound `k`:

- **The Game window's pace.** A Cook and its share of the drags take `GAME_WINDOW_SECONDS_PER_COOK` (3 s: a Cook shows in 0.3-0.55 s, measured; the study's 2.3 drags a Cook at about 1 s with the read and chain wait), so the window carries `GAME_WINDOW_COOKS_PER_HOUR` (1,200). While the generation's Cooks an hour at `c* - k` (fuel per hour over the cost) stay within it, all the fuel is cooked and one Tier down is 1.3-1.6x the Progress per unit of fuel (the study), so deeper is better. Past it the window cooks the same number of Cooks a Tier lower, each worth half, and the rest of the fuel waits at the cap: 1.83x the Cooks for 1.3-1.6x the Progress per fuel is a loss. So `k` is the largest offset within the window.
- **The study's range.** Never deeper than `MAX_COOK_OFFSET` (6): the study measured `c* - 6` and nothing deeper.

On the live account (c* = Tier 37, cap 4.29e10, about 7.2e12 fuel an hour measured on screen) this is Tier 35 (`c* - 2`) at about 860 Cooks an hour, a Cook's fuel every 4.2 s; Tier 34 would need one every 2.3 s. On the Sample Save it is Tier 30 (`c* - 6`, about 355 an hour). When `c*` alone is faster than the window, `k` is 0 and the Cooks an hour are the window's; the step says the rest of the fuel waits at the cap.

The pick is paced by the Save formulas' generation. Its figure for the live account could not be read on the server (no Save there yet: the view is not signed in), so the gap the supervisor saw between the Save's generation and the screen is not measured; a lower formula figure picks a deeper Tier than the screen would. Reading the fuel from the screen is #257.

Upgrade scoring and the Knowledge rate count the Cooks an hour of whichever mode is set (the station carries the setting into every forecast). With no budget Superior Sushi Skillz is worth Progress again wherever `MAX_COOK_OFFSET` or the window sets the depth, since a higher `c*` raises the Tier cooked.

Left for the live pass of #244: `GAME_WINDOW_SECONDS_PER_COOK` is an estimate from a Cook's time and the study's drags per Cook, not a measured fill; the fuel that goes over the cap while a full-Board Burst plays (a Burst of 40 Merges takes longer than the 21 s the cap holds) is not counted; the fill time, Cooks an hour and fuel lost at the cap are measured there.
