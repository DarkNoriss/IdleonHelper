# Auto counts Knowledge and the Combo record at a Bonus horizon, and holds its Burst for a reachable record

_Amended by ADR 0119: what is said here of Auto holds for the Cook Script, but the buying, the Shakers and the wait for a later Cycle are gone._

_Amends ADR 0010. Amended by ADR 0015: with Heat of the East Wind owned, Auto holds for a full Board every Cycle (the Fill hold), and Cooks below the highest affordable Tier; the Record hold below stays for an account without the Wind._

_Amended by ADR 0038: a measurement (a bench, the worth of an Unreached sushi) turns the permanent bonuses into Progress at the station's realized Progress per hour, from the last 24 h of Cycle summaries. The planner keeps `progressPerHour` (fuel x Cook tier worth): at the realized scale its Bursts measured 0.62x by geo-mean._

Under the **Auto** Priority the planner's objective (ADR 0009) adds two permanent bonuses to **Progress**: **Knowledge** and the best **Combo**. A permanent bonus is measured in the units the upgrade optimizer already scores in (#217): the gain in `ln(bucks per hour) + ln(Progress per hour)`. It turns into Progress at `Progress per hour x Bonus horizon`, a named parameter of 24 hours. So a bonus that adds 1% to bucks for good counts like 1% of a day's Progress.

- **Knowledge.** Every **Creation** (a Cook, a Merge target, a Wind lift, a Salt lift) gives Knowledge EXP to the Tier it creates, and twice that (more with Fire Knowledge) in a Lithium (pink) column (#245). One EXP on Tier `t` is worth that Tier's **Knowledge worth**: the gain of its next level, divided by the EXP that level needs. The level price grows 1.5x per level and is the same curve for every Tier, so this favours the Tiers with the lowest levels for their bonus on its own. Auto never tries to "even out" Knowledge by hand. On the live Save, Tiers 60-63 are worth 30-350x more per EXP than any other.
- **Combo record.** A Burst or a Salt whose Combo beats the best Combo adds `ln(ComboMulti(new) / ComboMulti(best))`. The multi applies to all bucks: x8.1 at the live record of 692, x13 at 2,000, x24 at 5,000.

The choices this changes:

- **Merge targets**: of the two sushi in a pair, the planner picks which one stays, so Creations land in Lithium columns where the Wind chain allows.
- **Fires**: green under the 99% columns as before; the other columns get Charcoal (orange) while fuel is the **Bottleneck**, and otherwise **Lithium (pink)** once Lithium Firelighter and Seared Knowledge are owned (green before that). Off-Bottleneck green there adds under 0.01% of bucks.
- **Knowledge tab**: banked EXP becomes levels only while the station's BONUS tab is open. After the last Burst and the park, Auto opens it when the Save, plus the EXP of Auto's own Creations since, shows a level pending. It waits until no "LEVEL UP" badge is left (at most 10 s, named) and goes back to the SUSHI tab.
- **Record hold**: once Combo Meter is owned, Auto plans a Burst on the Board with every empty Slot cooked full. If that Burst beats the best Combo, Auto Cooks into the empty Slots as fuel comes and holds its Bursts until the Board is full, then plays one Burst for the record. If no full Board can beat the record, Auto Bursts every Cycle as before.
- **Salt on a held Board** goes on the full Board right before its Burst, not after it (#222). A Salt is one Combo of its own and lifts every piece at Tier 46 or lower, so the fullest Board gives the biggest Salt Combo and the most lifts.
- **Upgrades**: the score is `(Δln bucksPerHr + Δln ProgressPerHr + Bonus horizon x Δ Knowledge rate) / cost`. The Knowledge rate is the Knowledge worth earned per hour: EXP per hour per Tier times its worth, counted from the Creations of the last 24 h of **Cycle summaries**, or else from Cooks per hour with one Merge per Cook. Seared Knowledge, 2nd and 3rd Degree Searing and Lithium Firelighter get a score from it.

## Considered Options

- **Cook a lower Tier for more Creations.** Rejected. One Tier lower gives three Creations per unit of material for about 9% more fuel. On the live Save, the next level of the Tier below the Cook tier needs 4,300 Creations for +0.24% Plate effects, and the fuel is worth far more. The Cook-tier rule of ADR 0010 stands.
- **Lithium in every non-green column, even while fuel is the Bottleneck.** Rejected. While fuel is the Bottleneck every unit of fuel is a Cook, which is both Progress and a Creation.
- **Steer Cold and Milktoast Plates by Knowledge.** Rejected. Their EXP comes once a day (a Milktoast Plate gives 11 EXP a day on the live Save, one Creation gives 98). The top Tiers that would gain from it sit on Hot Plates for bucks. Cold and Milktoast keep counting x1 in the **Parked layout**.
- **A "Knowledge" Priority, or a rule that keeps levels even.** Rejected. Auto cannot move EXP between Tiers; the game gives it to the Tier created. The worth per EXP already prefers the cheap levels, and Knowledge's effects are bucks and Progress multipliers that the objective measures anyway.
- **Leave the record to the Combo record Priority (ADR 0010 as it was).** Rejected. The multi is permanent and large. A full-Board Burst costs next to nothing: Merges do not change Progress, Cooks fill the same Slots either way, Merges held out of orange columns keep their fuel, and a full Board has no gaps to cut Wind chains.

## Consequences

- The rules module reports each Creation (Tier, position) of a Merge, a Wind chain, a Cook read and a Salt. The Knowledge formulas (`KnowledgeXP_req`, the per-Tier bonus, EXP per Creation, the daily Plate EXP) join the formulas module and the Sushi Station Game-data doc. Category 1 (Knowledge EXP) counts through the Knowledge rate, like the Searing upgrades. Categories 5 (free Shaker) and 10 (Perfecto) and Tier 58 (never read by the game) are worth 0.
- Holding costs little but delays: new Tiers, the Tier limit and Knowledge levels come later by the length of the hold, and held Cook-tier pairs earn about 13% fewer bucks (2.31^-27 of the top sushi on the live Board). The Advisor and the session view show a hold with its planned score against the record.
- Slot moves wait for the empty Slots each Burst frees (#218 already defers them).
- **Push tier** keeps the highest Tier first and **Combo record** keeps the Combo score first, so the second always holds for a full Board; both rank Progress with these bonuses second.
