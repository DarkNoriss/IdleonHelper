# CLAUDE.md

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for `DarkNoriss/IdleonHelper` (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Game data

When a change reads a Save field, or learns something new about one, update that feature's Game-data doc in `docs/game-data/` and its row in the key index in the same change. Write unknowns as unknowns and mark guesses `guess`; never state a guess as fact. A new top-level key gets an index row even if it stays `unknown`.
