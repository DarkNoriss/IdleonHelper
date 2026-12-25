# The Cog board plan's bound is a multiple of a calibration

_#664. Amends ADR 0043 and ADR 0082 for the timed test of the **Cog board** plan._

`src/shared/construction/plan.perf.test.ts` bounded a plan at 12 s, and `auto`, which may plan twice, at 24 s. It failed at 12,057 ms with other projects' test hosts running beside it and the planner unchanged. The bound now moves with the machine: just before each plan the test times a fixed **reference work** on the same thread, and a plan may take a fixed multiple of that time. `auto` keeps two plans' worth.

- **The reference work** (`src/shared/testing/calibration.ts`) is of the planner's kind: seeded random swaps on typed arrays, each scored, accepted by `Math.exp` or taken back. It imports nothing a planner uses, not even the seeded random numbers, so a slower planner cannot slow its own yardstick. Its score is counted again from nothing at the end and must match.
- **It is timed once**, after an untimed warm-up, and printed. It is not repeated until it fits.
- **The multiple** is 2.28 times the median ratio of one plan on a quiet machine, rounded down. 2.28 is the headroom 12 s had over the measured 5.25 s.
- **The test's timeout is 5 min**, to catch a hang only (ADR 0072).
- **The size of the reference is part of the multiple.** Whoever changes one measures the other again.

## Measured

**Still missing: the quiet runs, so the multiple in the test (12) is provisional.** On 2026-12-25 no quiet window came in the turn: another project's test hosts and compiler took 66 to 100 % of the CPU together with the game and these runs.

Calibrations a plan took, `auto` divided by its two plans, with a reference of 1,500,000 steps:

| Run                                                      | auto | 1 : 1 : 4 | flags | build | exp  | One calibration, ms |
| -------------------------------------------------------- | ---- | --------- | ----- | ----- | ---- | ------------------- |
| Other projects' load, uneven, 1                          | 6.2  | 11.0      | 6.6   | 8.2   | 8.9  | 929 to 1,705        |
| Other projects' load, uneven, 2                          | 12.1 | 7.7       | 8.0   | 7.9   | 7.8  | 1,065 to 1,290      |
| With a busy worker per logical processor, 1              | 10.2 | 8.8       | 8.8   | 10.9  | 10.1 | 1,713 to 1,982      |
| With a busy worker per logical processor, 2              | 11.8 | 9.4       | 8.7   | 10.0  | 11.3 | 1,663 to 2,319      |
| The same load, planner slowed (`STEPS` times 3)          | 32.0 | 19.6      | 26.4  | 28.1  | 16.5 | 1,999 to 2,934      |

The busy workers ended during the last goal (exp) of the slowed run.

## Known limit

The calibration sees the load just before the plan. Load that starts during a plan slows only the plan and can still fail it. Load that ends during a plan leaves the bound looser for that plan.

## Considered Options

- **A higher fixed bound.** Rejected in ADR 0043: a loose one no longer catches the regression it was written for.
- **A smaller plan as the yardstick.** Rejected: it would slow down together with the planner and hide the slowdown.
- **Plain arithmetic as the yardstick.** Rejected: it may react to load differently than a planner does.
- **One calibration for the file.** Rejected: the file runs for half a minute or more, and the load can change between goals.
- **Timing the reference after the plan as well.** Rejected: the larger of the two would loosen the bound whenever load comes or goes, and their mean only halves the limit above. It can be added when that limit is met.
- **Planning again when the bound is missed.** Rejected in ADR 0043: a failing test is a defect.
