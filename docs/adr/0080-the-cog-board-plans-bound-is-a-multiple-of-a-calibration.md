# The Cog board plan's bound is a multiple of a calibration

_#664. Amends ADR 0043 and ADR 0082 for the timed test of the **Cog board** plan._

`src/shared/construction/plan.perf.test.ts` bounded a plan at 12 s, and `auto`, which may plan twice, at 24 s. It failed at 12,057 ms with other projects' test hosts running beside it and the planner unchanged. The bound now moves with the machine: just before each plan the test times a fixed **reference work** on the same thread, and a plan may take a fixed multiple of that time. `auto` keeps two plans' worth.

- **The reference work** (`src/shared/testing/calibration.ts`) is of the planner's kind: seeded random swaps on typed arrays, each scored, accepted by `Math.exp` or taken back. It imports nothing a planner uses, not even the seeded random numbers, so a slower planner cannot slow its own yardstick. Its score is counted again from nothing at the end and must match.
- **It is timed once**, after an untimed warm-up, and printed. It is not repeated until it fits.
- **The multiple is 15**, chosen by the supervisor from the measurements below. It is about 1.9 times the median ratio of one plan on a quiet machine, less than the 2.28 times that 12 s was of the measured 5.25 s.
- **The test's timeout is 5 min**, to catch a hang only (ADR 0072).
- **The size of the reference is part of the multiple.** Whoever changes one measures the other again.

## Measured

On 2026-12-25 on an i5-10500T, with a reference of 1,500,000 steps. Each number is the calibrations one plan took; for `auto` it is divided by its two plans.

| Run                                         | auto | 1 : 1 : 4 | flags | build | exp  | One calibration, ms |
| ------------------------------------------- | ---- | --------- | ----- | ----- | ---- | ------------------- |
| Quiet, 1                                    | 7.1  | 8.5       | 7.5   | 7.4   | 9.0  | 603 to 770          |
| Quiet, 2                                    | 7.6  | 8.7       | 7.9   | 7.0   | 8.5  | 625 to 806          |
| Quiet, 3                                    | 7.9  | 8.0       | 7.4   | 7.9   | 8.3  | 613 to 659          |
| Quiet, 4                                    | 6.7  | 7.7       | 7.5   | 8.2   | 8.9  | 604 to 772          |
| Quiet, planner slowed (`STEPS` times 3)     | 19.3 | 24.3      | 18.8  | 21.3  | 20.2 | 636 to 747          |
| Other projects' load, uneven, 1             | 6.2  | 11.0      | 6.6   | 8.2   | 8.9  | 929 to 1,705        |
| Other projects' load, uneven, 2             | 12.1 | 7.7       | 8.0   | 7.9   | 7.8  | 1,065 to 1,290      |
| With a busy worker per logical processor, 1 | 10.2 | 8.8       | 8.8   | 10.9  | 10.1 | 1,713 to 1,982      |
| With a busy worker per logical processor, 2 | 11.8 | 9.4       | 8.7   | 10.0  | 11.3 | 1,663 to 2,319      |
| The same load, planner slowed               | 32.0 | 19.6      | 26.4  | 28.1  | 16.5 | 1,999 to 2,934      |

- Quiet means that the game ran and no test, build or compiler did (CPU 1 to 51 %, mostly under 30 %).
- The unchanged planner took 6.7 to 9.0 on the quiet machine and at most 12.1 under load. The slowed one took at least 18.8 on the quiet machine and 16.5 under load. **15 lies between 12.1 and 16.5**, so it tells all these runs apart. With a quiet calibration of about 0.66 s it is about 10 s a plan.
- The 16.5 is of the goal exp. The busy workers ended during it, so its calibration saw the load and about half of its plan did not.
- The multiple was 12 in the first three quiet runs and in all runs under load, and 18 in the two quiet runs after them. All are judged here by their ratios.

## Known limit

The calibration sees the load just before the plan. Load that starts during a plan slows only the plan and can still fail it. Load that ends during a plan leaves the bound looser for that plan.

The multiple comes from one PC. That another processor runs the plan and the reference in the same ratio is not measured; there the runs above have to be made again first.

## Considered Options

- **Today's headroom in full**: 2.28 times the quiet median of 7.98, rounded down to 18. That was the rule set before the measurements. Rejected: the slowed planner failed 18 only narrowly on the quiet machine (18.8), and its 16.5 under load would have passed. 15 gives away headroom under load for it: a normal plan has 12.1 against 15.
- **A higher fixed bound.** Rejected in ADR 0043: a loose one no longer catches the regression it was written for.
- **A smaller plan as the yardstick.** Rejected: it would slow down together with the planner and hide the slowdown.
- **Plain arithmetic as the yardstick.** Rejected: it may react to load differently than a planner does.
- **One calibration for the file.** Rejected: the file runs for half a minute or more, and the load can change between goals.
- **Timing the reference after the plan as well.** Rejected: the larger of the two would loosen the bound whenever load comes or goes, and their mean only halves the limit above. It can be added when that limit is met.
- **Planning again when the bound is missed.** Rejected in ADR 0043: a failing test is a defect.
