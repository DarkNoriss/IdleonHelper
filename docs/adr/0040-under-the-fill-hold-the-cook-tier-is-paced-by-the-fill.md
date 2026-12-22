# Under the Fill hold the Cook tier is paced by the fill

_Amended by ADR 0045: the pick is the highest Tier the fill's fuel keeps at the window's pace, read on the Fires on screen, and the bar is kept on the way down; the fill's generation and the 2 s window stand._

_Amends ADR 0015 (the no-budget Cook tier: "as far as the Game window can Cook the fuel as it comes"). Reopens #307's rejected "steadier fuel generation" with the live data it lacked. #340, from the #244 soak 6._

With Heat of the East Wind owned and no **Cook rate budget**, **Auto** is always under the **Fill hold**. For this case, the **Cook tier** pick (`cookTierPick`, and its keep of a deeper Tier on the fuel bar, #298) changes two inputs:

- **The generation is the fill's.** The pick uses the log mean of two generations: `g0`, the **Board** as read, and `g1`, the same **Board** cooked full at the Tier on the fuel bar. The mean is `(g1 - g0) / ln(g1 / g0)`, and it is `g0` when the two are equal. Before, the pick used `g0` alone.
- **The window is a Cook in a fill:** one every 2 s, where it was "a Cook and its drags", 3 s.

`COOK_TIER_KEEP_MARGIN` (1.5), `MAX_COOK_OFFSET` (6), the limited mode and the no-Wind pick are unchanged.

## Why

**The pick read the emptiest Board of the Cycle.** A Cycle starts on the **Board** its last held **Burst** left. Since ADR 0035 that **Burst** makes 72-90 **Merges** and leaves 15-38 of 100 **Slots** filled, so its Charcoal moves with how many sushi it left. In soak 6 the generation at the pick was:

- 6.4e8 /s with 15 sushi left;
- 1.9e9 /s with 37 left.

Tier 34's band is 8.3e8-1.53e9 from scratch, kept up to 2.29e9. So the bar went to 33 five times and to 35 once in 10 Cycles. Soak 5 held 34 in all 10. Its Bursts left 20-33 sushi, and its picks read 8.5e8-1.8e9: never under 33's line, and kept at 34 on the two above 1.53e9. #307 had seen a 1.7x swing and widened the keep margin. This swing is 3x.

**The fill makes more fuel than that Board.** Every Cook into an orange column adds Charcoal, so the generation climbs from `g0` to `g1` as the fill goes. On the 12 recorded **Bursts** of 2026-12-20 (the real Save, c* 37), after the park:

| generation              | range          | pick, bar kept (#298)         |
| ----------------------- | -------------- | ----------------------------- |
| `g0`, the Board as read | 1.5e8-3.5e9 /s | Tier 31-36                    |
| log mean                | 7.5e8-3.7e9 /s | Tier 33-36, 34-35 in 10 of 12 |
| `g1`, cooked full       | 2.1e9-4.0e9 /s | Tier 35-36                    |

The fill is paced by fuel ("every fill waited on fuel"). A fuel-paced fill takes `cost / g` per Cook, so its time over N Cooks is the cost over the harmonic mean of the generation. When each Cook adds the same Charcoal, that harmonic mean is the log mean. Real Cooks add Charcoal only in orange columns and in the order Auto fills, so the log mean is an estimate. It needs only the two Boards, and it is computed in microseconds.

**The window was a Cook plus its drags.** ADR 0015's 3 s was the Game window's time for a Cook and the drags that merge it. Under the **Fill hold** the drags wait for the **Burst**, so the fill is Cooks back to back: 1.76 s a Cook in ADR 0035's fit of 64 held Cycles, and 1.4 s in soak 6's fastest fill (Cycle 3). Rounding up to 2 s keeps a margin for Cook misses (#293) and a busy machine. A longer window picks a higher Tier, so the rounding errs toward fuel that waits on the Cooks rather than the other way.

**Together they hold Tier 34 on the live account.** At 2 s, Tier 34 is the pick from scratch for 1.25e9-2.29e9 fuel/s and is kept on the bar up to 3.43e9. Soak 6's fill means come out at about 1.5e9-2.7e9. That estimate takes `g1` from each Cycle's leftovers plus its Cooks' Charcoal, with the Save's Fire effect base, so it is an estimate and not a replay. Either change alone falls short:

- the log mean at 3 s puts the bar at 35 once the mean passes 2.29e9;
- 2 s on `g0` picks 33 for every leftover Board under 1.42e9.

## Considered Options

- **Pace by the full Board (`g1`).** This is #307's third option. Rejected: it is steady (1.9x across the corpus), but it is the generation of a Board that makes no Cooks. The Cooks happen while the Board is filling. It picks Tier 35-36 at 3 s, and at 2 s it still sits above the fill's pace.
- **Make the switch down sticky** (keep the bar's Tier unless the pick clearly beats it). #307 rejected this, and it stays rejected. It hides the dip instead of reading the generation the Cooks are made at. A real drop in fuel would also hold the bar too high for a Cycle.
- **Simulate the fill Cook by Cook** (each Cook into the next empty **Slot**, the generation after each). Rejected for now: it is closer when the orange columns fill unevenly, but it needs Auto's fill order inside a pure pick that the Advisor and the optimizer share. The log mean is within 1.1x of a row-major simulation on the corpus, `fill avg` against `logmean`. Revisit this if a soak shows the pick off by a Tier.
- **Buy fuel upgrades.** Rejected as the fix: more fuel makes this rule pick a higher Tier, not hold 34. The shop already prices fuel by the Cooks Auto really makes (ADR 0015, #263).
- **Measure the fill pace live** (the fuel clock over the last fill). Rejected: it is history, not this Board. A Cycle after a **Burst** that left 15 sushi would be paced by one that left 38.

## Consequences

- **One pace, Auto and Advisor alike.** `windPaceOf` gives the fill's generation, so the Advisor's Cook-tier step, the Knowledge rate from Cooks, the upgrade optimizer and the purple step's Progress term (ADR 0022) all use it. On a full Board nothing changes in the generation. The 2 s window moves every no-budget Wind pick about two thirds of a Tier deeper (`ln 1.5 / ln 1.83`).
- **The Advisor's step text** names the fill's generation and a Cook every 2 s in a fill.
- **Fill length.** Each Cook in a fill made at Tier 34 instead of 33 costs 1.83x the fuel. A fill after a long **Burst** takes longer, and the **Board** it bursts has a Cook band one Tier higher. Soak 5 (all 34) made about 7.3e18 Progress an hour, soak 6 about 4.2e18. Most of that gap is **Combo**, not Cook tier. Live acceptance checks the Tier.
- **The purple step.** It reads the same post-**Burst** **Board**, and soak 6 flipped columns 3-5 16 times in 10 Cycles. It now sees the fill's pace through `cookProgressPerHour`. Flips that remain are a separate issue.
