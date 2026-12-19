# One pure Sushi rules module, and one planner that searches on its simulator and checks each step on screen

The Sushi Station's rules (Merge, move, swap, the Wind chain, the Tier limit, Combo score, Cook) live in one pure module that the Scripts, the Advisor page and the optimizer all import, so there is one copy of each rule. On top of it sits one planner: it searches sequences of actions on the module's simulator against an objective it is given, and it does not encode strategy in hand-written cases. The Script carries a plan out step by step: after each action it waits until the watched Slots change, reads the whole board, and compares it with what the simulator predicted. While they agree it keeps going without a fresh read-and-sort pass; when they disagree (a Cook bonus, Copper's +2, an Unreadable Slot, a rule we got wrong) it plans again from the board it read. The planner never assumes an outcome it cannot know: a cooked sushi's Tier is read, not predicted.

## Considered Options

- **Keep the hand-tuned planners** (`planNextMerge`, `planCleanupMerge`, `planUnlockMerge`, the drain and floor flags). Rejected. Each rule there patches a board shape someone met live, the cascade is simulated in two places with a per-Sushi limit check that the live findings (#207) contradict, and a new goal (Combo record, Push tier) would mean another set of cases. A search over a correct simulator finds those moves by itself and takes new goals as a different objective.
- **Plan once per read and always re-read and re-sort between Merges.** Rejected. A Burst must land Merges inside a Combo window of about 5.6 s, and a sort between Merges costs drags and breaks the arrangement the plan relies on. Predict-and-verify spends one board read per step and re-plans only when the game surprised us.
- **Trust the prediction and skip the check.** Rejected. Cooks come out +1 at random, Copper adds +2 at random, and parts of the rules (the Tier limit's boundary, the cap of 25, a locked Slot in a chain) are not observed yet. An unchecked plan would drag sushi that are not where it thinks.

## Consequences

- The old planners, the duplicated cascade code in `sushi-station-board.ts` and `sushi-station-planner.ts`, and their flag-driven tests go when the rewrite lands. Their live lessons stay as simulator tests.
- Rules not yet observed are parameters with a stated default (Tier limit checked on the merged pair's Tier before the Merge, at or below; cap 25; a locked position stops the chain; Copper ignored). A wrong default shows up as a disagreement on screen, which re-plans and logs; fixing it is a one-line change plus a test from that Frame.
- The module lives where both the main process and the view can import it, because the Advisor shows plans without clicking.
