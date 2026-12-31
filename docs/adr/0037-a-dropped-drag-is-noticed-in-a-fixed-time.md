# A dropped drag is noticed in a fixed time, whatever its Wind chain

_Amends ADR 0009 (predict-and-verify: after each action the Script waits until the watched **Slots** change). #337, from the #244 soak 5. Amended by ADR 0123: a **Swap** that was sent again is watched for a swap back, and no **Arrangement** is batched._

The first verify read after a drag waits at most `VERIFY_TIMEOUT_MS` (1500 ms) for a watched **Slot** to change, for every step: a **Merge** of any length, a Move, a Swap, and the one read after an **Arrangement**'s batched Swaps (ADR 0021) and its Merge-guard reads. It no longer grows with the predicted Wind lifts. The chain wait (#205) and the settle reads keep their per-lift times.

## Why

The timeout was `STEP_MS (1250) + CHAIN_BASE_MS (150) + LIFT_MS (80) x lifts + 1500`: 2.75 s for a Swap, 3.0 s for a 2-lift **Merge**, 4.7 s for a 23-lift one. But a drag the game takes shows its first change at mouse-up: the source empties and the target Tiers up. The chain lands after that, and the chain wait has its own reads. So the lifts only delayed noticing a drop.

- **Measured** (#244 soak 5, 100 % CPU): the 1-read steps first changed 0.06-0.55 s after the drag, p95 0.24 s. The 21 dropped drags were noticed 3.1-4.7 s after it.
- **What it cost**: the **Combo** window is 6 s from the last Tier-up. A dropped 23-lift **Merge** noticed after 4.7 s left 1.2 s of the window; the **Burst** ended with 17 sushi unlifted in the Cook band. Since #244 a dropped drag is sent again at once, so detection is most of a drop's gap.

1500 ms is about 2.7 times the slowest first change measured.

## A drag taken after the timeout

A false "not taken" sends the drag again:

- **Merge or Move**: the source is empty, so the second drag does nothing and the verify read sees the **Board** changed. The step goes on as taken. The game drops queued Wind chains on a mouse-down on a Board sushi (ADR 0009); this mouse-down lands on the empty source, and whether that cuts the chain too is unknown. A cut chain reads as a mismatch and re-plans.
- **Swap**: the second drag swaps the two **Slots** back. The read shows the **Board** as before, so the step is counted as dropped twice and re-planned from the **Board** read. Nothing is lost but the two drags, and it needs a first change slower than 1.5 s. Accepted rather than giving Swaps a longer timeout.
- **Arrangement**: a batch that reads no change ends as dropped and re-plans, as before; it sends nothing again.

## Considered

- **Keep the per-lift timeout, shorten the margin.** Still 3+ s for a long chain, for no reason the first change needs.
- **A longer timeout for Swaps only**, against the swap-back above. Rejected: the case needs a first change three times the slowest measured, and costs one re-plan when it happens.
