# Heavy work runs off the view thread and off the Bun main thread

The app has two threads that must always answer: the view's thread, which paints the page and takes the click on Stop, and the Bun main thread, which receives that click over RPC, hears the panic hotkey, cancels a **Run** and forwards log lines. Work that computes for longer than 50 ms in one go (a named budget) does not run on either of them. It runs in a worker: a Web Worker in the view, a Bun `Worker` in the main process, or the backend when it is image work.

A stopped Script is the reason. A **Run** is cancelled by a message that the Bun main thread has to read. While that thread computes, the message waits, the Script keeps the mouse button it holds, and the page shows the last state it was sent. While the view's thread computes, the player cannot press Stop at all. A Script that cannot be stopped at once is a defect, whatever it was doing.

Most of a Script needs no worker. A Script waits on the backend through the **Game** seam, and a wait gives the thread back. The rule is about the pure code between the waits: planners, solvers, optimizers, simulators, parsing a whole **Save**.

## Considered Options

- **One worker per Script.** Rejected. A Script is mostly waits, and a worker per Script would put the Game seam, the Run's cancel and the log stream behind a second message hop for no gain. Only the computing part moves.
- **Keep heavy work on the thread and cut it into slices that yield.** Allowed only for work that is already under the budget per slice. Rejected as the general rule: the planner's beam search has no natural point to yield at, and a missed yield brings the freeze back without a failing test.
- **Leave it to each feature.** Rejected. The Sushi Station page ran the planner during render and stayed black for five seconds while a Run was active; Auto ran the same planner on the Bun main thread after every Merge. Neither was noticed until the live game.

## Consequences

- The view never runs a planner, solver or optimizer during render or in an effect. It asks a worker, paints at once with what the **Save** gives it, and shows that the answer is still coming. `lib/off-thread.ts` is the common part; `plan-off-thread.ts` and `use-next-steps.ts` on the Sushi Station page are the pattern.
- The Bun main process hands the same kind of work to a Bun `Worker`. `scripts/_shared/planning-thread.ts` is the common part, and the Sushi Station's `planning-thread.ts` the pattern. A request to a worker carries the Run's cancel, so a stopped Run does not wait for an answer nobody needs.
- Code that may run in a worker is pure and takes plain data: no **Game**, no RPC, no file handles. The shared modules under `src/shared` already are. One worker is the exception: `local-save.worker.ts` (#488) opens the **Local save**'s files itself, read-only, because reading them is the work.
- A worker that fails to start falls back to the thread, after the first paint in the view, and logs that it did. The feature still works; it is slow and says so. Work too long for that (a forecast of minutes) may have no fallback: it is refused, and the caller says that it is not available. The Research page's 30-day forecast (`forecast-off-thread.ts`, #421) has none either, though it takes seconds: a page that froze for them could not take the click on Stop. It has a worker of its own, so no plan waits behind it. The **Local save** has none in the main process: a worker that does not start leaves it unreadable (`local-save-thread.ts`).
- One wait on the Bun main thread is allowed: `before-quit` waits for a close of the game that is in progress (`waitForClose` in `freeze/finish-close.ts`, #460), for at most 24 s and only while the app quits. Nothing runs after that handler, so it has to be synchronous, and half a close would leave a process of the game without a window. There is no Run left to stop then.
- A test guards each use, in two parts (ADR 0043). In the gate, without a clock: the page paints while the answer is pending and its render plans nothing, and while the worker answers the calling thread plans nothing (a spy on the in-place planner counts zero calls). In `bun run test:perf` (`*.perf.test.ts`), timed: the page paints inside a bound, and the thread is never held longer than the budget while a full **Board** is planned.
- Stop and panic are checked in the live game for every new Script, with the heaviest input it can meet.
