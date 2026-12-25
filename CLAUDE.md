# CLAUDE.md

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for `DarkNoriss/IdleonHelper` (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Dev app

A second dev app on this machine sets its own view port and data folder. See `docs/agents/dev-app.md`.

### Game restart

Never turn "restart a frozen game" on without the supervisor's word for that one time. See `docs/agents/game-restart.md`.

## Responsiveness

The view's thread and the Bun main thread must always answer, or a Script cannot be stopped. Never compute for more than 50 ms in one go on either: no planner, solver, optimizer, simulator or whole-Save parse during render, in an effect, or between a Script's waits. Put it in a worker (Web Worker in the view, Bun `Worker` in the main process) and show that the answer is pending. A Script's waits on the Game seam need no worker. See `docs/adr/0014-heavy-work-runs-off-the-view-and-main-threads.md` for the patterns and the tests each use needs.

## Input to the game

The game can lose a click or a drag when it stalls, and can show one late. A Script never assumes that input landed: it reads the result, and redoes only what the read shows did not land, up to a limit. See `docs/game-input.md` for the patterns and what does not help, and `docs/adr/0070-a-lost-drag-is-read-back-and-sent-again.md` for the decision.

## Game data

When a change reads a Save field, or learns something new about one, update that feature's Game-data doc in `docs/game-data/` and its row in the key index in the same change. Write unknowns as unknowns and mark guesses `guess`; never state a guess as fact. A new top-level key gets an index row even if it stays `unknown`.
