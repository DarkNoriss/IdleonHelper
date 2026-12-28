# The gate asserts no wall-clock speed

_#345. Amends the test consequence of ADR 0014._

`bun run test`, the gate's test step, asserts behaviour only. No test in it bounds how long a plan, a render or a worker answer takes, and none counts on a timer firing in time. Those bounds live in `*.perf.test.ts` files beside the code they measure, and `bun run test:perf` runs them, one file at a time, at the gate's 30 s timeout (ADR 0072).

- **The gate** is `bun test --parallel` with `*.perf.test.ts` ignored. Files run in Bun worker processes, each in a fresh global (`--parallel` implies `--isolate`). Its per-test timeout is 30 s: in the gate a timeout catches a hang, not a slow machine.
- **ADR 0014's guard** for each use of heavy work stays in the gate, without a clock. The calling thread is watched by a spy on the in-place planner entry (`answerPlanning`, `nextSteps`, `plan`): while a worker answers, the calling thread calls it zero times; a page that paints with the plan pending calls it zero times; a worker that cannot start falls back, and the spy counts the calls. The clock-based guards (the thread held under 50 ms while a full **Board** is planned, the Arrangement of a full 100-Slot **Board** within 5 s, a cancel ending the wait within 50 ms, the Advisor painting within 150 ms) are the perf script's.
- **Heavy tests in the gate are cheap.** A test that checks that the worker answers as planning in place sends a small budget. A test that plans the **Sample Save** shares each plan with every other test in its file that asks the same question, keyed by the **Save** edit and the settings. The exact numbers asserted on the **Sample Save** stay at the production budgets; the next-steps tests are split into three files so the parallel workers share them.
- **Stop answered at once**, on a plan that never answers (`auto.test.ts`, `sushi-modes.test.ts`), is an order, not a time: a 0 ms timer set at the cancel runs after the Run has ended. A Run that waited on any timer before it ended fails it.
- **The Queue's timer tests** (`engine.test.ts`) run on Bun's fake timers and `Date.now()`: the test moves the clock on, so a Run due in 30 ms is due in 30 ms of the test's clock, however busy the machine is.
- Two 1 s bounds stay in the gate, each far from both sides of what it tells apart: a Stop while the Cycle waits for fuel, cancelled 10 ms in (`auto.test.ts`), and a cancelled request that fails after its 20 ms grace, not its 10 s timeout (`live-game.test.ts`).

- **A hold is measured up to three times** (#663). A hold test takes the longest gap between ticks of a timer on the thread while a worker answers; over a 7 s request that is one number out of about 1,300 ticks, and one tick the machine delivers late fails it. `steadyHold` (`src/shared/testing/steady-hold.ts`) measures again, up to three times, and the test passes on the first measure under the bound. It prints every try. The bound stays ADR 0014's 50 ms: work the thread does on every request is there in every measure and fails all three, a late tick is not. Two limits: load that never lets up can still fail all three, and a hold that comes only on the first use of a worker, or now and then, passes on a later try. A test with no warm-up request therefore no longer fails on a cold hold; the printed tries show it (a first try over the bound, the next far under). Only the hold is measured again: a time limit in the same test (a plan within 5 s) bounds the longest of the tries.

Run `bun run test:perf` when a change touches a planner, solver, optimizer, simulator or a worker that runs one, on a quiet machine. It is not part of the gate.

The bound on the **Cog board** plan is a multiple of a calibration timed in the same run, not a fixed time (ADR 0080).

The **Grid shape** plan of the largest account (`src/shared/research/shape-plan.perf.test.ts`) is bounded by its steps, not by a time (#783). The test counts with spies, so the planner has no hook for it: the grids scored, the searches for the best **Lenses**, the moves played and the places looked at. Each may be at most half as much again as was counted when the bound was set. The same planner on the same account takes the same steps on any machine under any load. The time is printed and bounds nothing. Two limits: a step that itself becomes slower is not seen, and neither are the layouts tried inside one search for the best Lenses, which has a count limit of its own and a perf test beside it. Whoever changes the planner on purpose counts again and moves the bound in the same change.

That bound guards the planner's work, not its time on a thread: it is no proof of ADR 0014's 50 ms. These tests guard that for the Grid shape plan, timed, in `bun run test:perf`:

- `src/bun/scripts/world7/research/planning-thread.perf.test.ts`, "the main thread keeps answering while the Grid shapes are planned": the Bun main thread, on the known account with four Grid shapes. "... while the Dashboard alerts are worked out" plans them too.
- `src/mainview/app/pages/world-7/research/research-page.perf.test.ts`, "never holds the thread for 50 ms while a large account is planned": the view's thread, on a level 100 account with ten Grid shapes.

In the gate, without a clock, `planning-thread.test.ts` and `plan-off-thread.test.ts` beside them check that neither thread plans in place.

Counted on 2026-12-29 on the largest account, each run alone: 306 grids scored, 194 searches for the best Lenses, 6,440 moves played and 377,205 places looked at, the same at 27 % CPU (before the run) as at 53 %. With the limit of the moves search doubled it played 12,440, and the test failed.

## Why

On main d2f0528 the suite took 103-107 s, 860 tests in 77 files, half of it in four Sushi Station files that planned full **Boards** again and again. Tests bounding a full **Board**'s plan at 5 s took 3-4 s alone. They failed under any load (6 failures in one run at 19 % CPU, none in the next two), and every building agent then re-ran files alone and on main to tell a flake from a defect.

## Considered Options

- **A count or percentile of the gaps, for the hold tests.** Rejected: it lets one real long hold pass, and one is what ADR 0014 forbids.
- **The thread's CPU time, for the hold tests.** Not possible: Bun gives CPU time for the whole process, the worker's included.
- **Raise the bounds.** Rejected: any bound on a shared machine is a flake rate, and a loose one no longer catches the regression it was written for.
- **Fake timers for the planner guards.** Not possible: the planner is computation, not waiting, and its cost is what the guards bound.
- **Delete the speed tests.** Rejected: ADR 0014's freezes were found only in the live game; the perf script keeps them measurable.
- **Run the gate serially, only cheaper.** Rejected: the planner tests that must assert exact Sample Save numbers cost seconds each at the production budget, so the floor stays near a minute. `--parallel` spreads them over the machine's cores.

## Why a hold is measured again

On main c3969dbb the held Burst's stop on a full 100-Slot **Board** was measured six times in one process, on a machine at about 34 % CPU from other work. Four measures had a longest gap of 10.1 to 12.4 ms and no gap over 20 ms. Two had 54.7 and 89.3 ms, with 8 and 50 gaps over 20 ms and the whole request slower: the thread was not scheduled. No bound tells 89 ms of that from a real hold; a second measure does.
