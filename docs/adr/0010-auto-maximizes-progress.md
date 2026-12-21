# Auto maximizes Progress: Tier-1 sushi worth gained per hour, with fuel valued at the Cook tier

_Amended by ADR 0013: under the Auto Priority the objective also counts Knowledge and the Combo record at a Bonus horizon, off-Bottleneck columns get Lithium (pink) instead of green, and Auto holds its Burst for a reachable Combo record. "How, still open on the map" for Combo record is settled there._

_Amended by ADR 0035: under the Fill hold, a Merge's Charcoal loss counts nothing (the fuel cap holds a few Cooks and the next Cycle Cooks the freed Slots full), so the last bullet below holds only for Bursts that are not held._

_Amended by ADR 0015: with Heat of the East Wind owned, the Cook tier is the Tier below chosen here by as many Tiers as the Cook rate budget allows, and Auto fills the Board before every Burst. The rule below stays for an account without the Wind._

The planner (ADR 0009) takes its objective as a parameter. Under the **Auto** Priority that objective is **Progress**: how many Tier-1 sushi the **Board** is worth (the sum of `2^t` over every sushi of 0-based Tier `t`) gained per hour. Fuel counts at what the **Cook tier** turns it into, `2^c / cost(c)` per unit of fuel, so fuel generation from Charcoal (orange) **Fires** is worth something, and every Wind lift adds `2^t`. Bucks do not enter the objective: between **Bursts** the sushi sit in the **Parked layout**, which is chosen for bucks on its own. **Push tier** ranks the highest Tier first and Progress second; **Combo record** ranks beating the best **Combo** first (how, still open on the map).

Around it, the same model settles:

- **Cook tier**: the highest Tier at or below the max Cook tier whose fuel cost (`10*1.83^t - t^2`) fits under the fuel cap. With less fuel than that, Auto waits for fuel and never cooks a lower Tier: material per fuel grows about 1.09x per Tier, one Cook takes one Slot, and waiting below the cap wastes nothing. The Cook bonus is the same at every Tier, so it only feeds forecasts.
- **Fires**: Auto may change Fire types, behind a setting "Let Auto set Fires" (on by default). Barium (green) goes under the fewest columns that hold the sushi earning 99% of the sushi bucks (a named parameter). While fuel is the **Bottleneck** every other column gets Charcoal (orange); otherwise every column gets green.
- **Parked layout**: each Slot gets `Plate x Fire`; sushi sorted by bucks pair with Slots sorted by that multiplier (rearrangement inequality). Leftover sushi fill the orange columns first, empty Slots go outside them.
- **Merges in an orange column** lose fuel (two Tier-`t` give `2t%`, the merged one `(t+1)%`), and the objective counts that loss, so the planner Merges there only when it buys a lift, a new Tier or a Slot for a Cook.

## Considered Options

- **Bucks per hour after the Burst** (sushi income x Plates x Fires, x1.1 per new Tier, the Combo multi), Progress as tie-break. Rejected. It scores the moment as the game shows it, and upgrades are paid in bucks, but on the live Board a Tier-36 Cook is worth about `2.31^-27` of the top sushi in bucks. So it would never value fuel, never pick orange Fires, and would Merge orange-column sushi for +15% bucks while losing fuel, starving the Cooks and lifts that make the future Tiers. Bucks still reach the player through the Parked layout, which takes nearly all of them with one green column (on the live Board the top 3 sushi earn 99.3% of sushi bucks).
- **Leave Fires to the player.** Rejected. A Fire click is free and can be undone, and on the live Board 14 of 15 green Fires add under 0.01% of bucks while orange there would give about 10x fuel generation. The setting lets a player keep them by hand.

## Consequences

- The optimizer, the Advisor and Auto score Boards with one Progress function from the rules module; the Advisor's forecasts use the expected Cook tier (`c + p`) and the Save formulas for fuel generation and cap.
- Fire changes are Auto actions with their own log line and on-screen check, like any other click.
- A player who wants bucks first has no Priority for it. Adding one later is a new objective, not a planner change.
