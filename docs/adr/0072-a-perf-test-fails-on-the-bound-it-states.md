# A perf test fails on the bound it states, and the Arrangement's bound stays 5 s

_#392. Amends ADR 0043: the timeout of `bun run test:perf`._

Three `*.perf.test.ts` tests failed on main. Two of them bound how long a thread is held, and never got to check it: planning a full **Board** a few times ran into Bun's default 5 s timeout, a limit nobody had chosen. The third, the **Arrangement** of a full 100-**Slot** **Board**, missed its stated 5 s because the planner did work it had no use for.

- **`test:perf` runs at the gate's 30 s timeout.** As in the gate, the timeout only catches a hang. What a test bounds is in its assertion: the thread held under 50 ms is the need (ADR 0014), however long the worker plans.
- **The Arrangement's 5 s stays.** It is asked for right before a held **Burst**, so no **Combo** window is open and no thread waits. What it costs is time in which the Cycle neither Cooks nor **Merges**. A held Cycle took 1.9 min on average in soak 14 (#244), so 5 s is under a twentieth of it. The twentieth is a choice; soak 14 itself played with 4.1 s on average and nothing broke.
- **The planner met it by dropping wasted work**, not by planning less. A drag on the simulator copies the **Board** once, where a **Merge** copied it twice, and a held **Burst**'s objective no longer adds up the Charcoal that ADR 0035 multiplies by zero. The plans are the same.

## Measured

The Arrangement of a full 100-**Slot** **Board** in the planning worker, as the perf test times it, main and this change in turn on an i5-10500T with the game running and no test or build running at the start of each pair (CPU under 40 %):

| pair | main f0564b1c, ms | this change, ms |
| ---- | ----------------- | --------------- |
| 1    | 6855              | 4886            |
| 2    | 6149              | 3225            |
| 3    | 5654              | 3046            |
| 4    | 5741              | 3046            |
| 5    | 6037              | 3103            |

Something else may have started during pair 1; it was not checked. For the same requests (the Arrangement and one plan under each **Priority**, held and not, and one **Burst** stop) both versions gave the same answers.

## Considered Options

- **Raise the Arrangement's bound to what it measured.** Rejected: it would have hidden that nearly half the planner's time was waste.
- **A narrower beam, or fewer forecasts.** Rejected: it changes the **Bursts** Auto plays, and the time is not needed.
- **A longer timeout on the two tests only.** Rejected: the next perf test would meet the same unchosen limit.
