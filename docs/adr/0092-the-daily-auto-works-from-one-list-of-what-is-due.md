# The Daily Auto works from one list of what is due, and the dashboard shows the same list

_Amended by ADR 0119: the Sushi Station has no Daily step._

_#631 and #620 of map #615. The list, its table and the dashboard's block are built (#674), its Daily steps are played (#675), and so are its short entries (#676). Changes ADR 0090: the **Daily plan** stays, and is now only the end of a longer list._

Some things are worth doing many times a day. A **Full Building** in a **Trimmed slot** loses all it takes in until somebody pays, and the fastest one fills again in under 4 minutes. A plan played once each **Game day** is far too seldom for them. So the app works out one **Due list** from the **Save**. The dashboard shows it, and the **Daily Auto** plays it: what the player sees as to do is what gets done.

The list has two kinds of **Due entry**:

- **Short entries** are due whenever the Save says so, many times a day: finish and pay a Full Building, move a full **Flag**, take the **Jewel Cogs**.
- **Daily steps** are the long Runs, due once each Game day, in the fixed order of the Daily plan: Construction with its hunt, the Sushi Station, Minehead. Research was one until ADR 0113.

**The Daily Auto goes to the game only when the list says that something is due**, never on a fixed beat. The short entries go first and the Daily steps last. A short entry that comes due between two Runs of a long step may go first too.

**Shortest gap.** From the end of one visit for short entries to the start of the next at least 15 minutes pass. It is a setting. It does not hold up the start of the Daily plan. It is not a limit on the Autos' own looks (ADR 0093).

## The list

- **One table in the code, in the order of the day**, holds every entry. An entry names its **Script** and jobs, whether it is due by the Save and when it will be, what it may spend, its page, and its line in the day's summary. A Daily step has its place in the order; the player cannot change it, because the order has reasons and is reviewed like code.
- **A switch per entry.** A new one starts switched off, until its live check has passed and the owner said yes to what it spends. An entry that is off still shows, as the player's to do.
- **The Daily Auto knows no mechanic.** Its tests run it with made-up entries. A new mechanic is its own Script plus its entries.
- **What is due is decided once.** The entries use the rule that the Auto and its page already share (`decideDue` of Construction, Research and Minehead). The Sushi Station has none yet that stands apart from its Script.
- **It is worked out in a worker** (ADR 0014) in the main process, at each new Save, after each **Run** and when an entry is predicted to come due; the view only shows it.
- **A time can be predicted**, such as when a Building will be Full, from the Save and its rates. It counts only as long after the Save as those rates are trusted. After that the list says "not known" and waits for a newer Save.
- **A Save is minutes behind.** What a Run did is not due again by a Save from before that Run's end. An entry that failed is not asked for again before its Auto's own wait is over.
- **"Not known" is not due.** Nothing is played on it.
- **An entry can be due on some days only**, as the Save decides. A weekly thing needs nothing more.

A Run therefore has to be asked for some of its Script's jobs only: paying a Building must not start a hunt. Construction Auto can do that already for jobs that failed.

## Measured and worked out

By the Construction session, from one Save of 2026-12-25 with the build rate taken as flat. Not checked again for this ADR.

| Shortest gap | Levels built on day 1, of 50 | Over 7 days, of 104 | Minutes in the game on day 1 |
| ------------ | ---------------------------- | ------------------- | ---------------------------- |
| 5 min        | 98%                          | 99%                 | 14.5                         |
| 15 min       | 98%                          | 99%                 | 12                           |
| 30 min       | 94%                          | 99%                 | 10                           |
| 60 min       | 88%                          | 97%                 | 8                            |
| 4 h          | 50%                          | 90%                 | 3.6                          |

- The burst lasts a day or two. After a week it is about 4 levels a day, after a month about 1.
- Opening Construction on every beat, due or not, would cost 25 minutes at a 15-minute gap instead of 12.
- Paying four Buildings took 35 s in town and 105 s from a fighting map, where a Frame takes 265 ms instead of 64 ms (measured by the supervising session, cause not known).

## Considered Options

- **The Daily plan once a day, and the rest left to each Auto's own looks.** This was ADR 0090 alone. Dropped: Construction Auto comes back at most once an hour after a Cycle, and the dashboard and the Autos would each say something else about what is due.
- **The list with no shortest gap.** Rejected: it takes the game from the fighting character every few minutes for about nothing.
- **Each Script registers itself, with a number for its place.** Rejected: the order of the day could be read nowhere.
- **The player builds and orders the list.** Rejected: the most to build, and an order that hurts becomes possible, such as Minehead before the Research squares that help it.

## Consequences

- The game is taken from the player's character several times a day, not once.
- The numbers above are for one account at one time. The gap is a setting for that reason.
- As built (#674, `src/bun/due-list/`): the worker gives what each row says by the Save, and the main thread puts over it what Runs did since, so a Run's work is off the list before the next look. A Run counts as not yet shown until game data comes that the app first had 10 seconds after the Run's end or later. Done, or nothing due, is then "not due", for 10 minutes at most: with no newer Save by then the game may be closed and a new day begun, so it is "not known". An end that does not say what is left is "not known".
- A plan (Construction, Research, Minehead with playing switched off) is made in a second worker, for one Save, and only when nothing else of the entry is due.
- "Not due" that holds for the day only, such as no Jewel Cog left, is "not known" once the daily reset has passed without a newer Save. The pages still show the old reason then.
- What Runs did is not kept over an app start. Until the game writes a Save, the list can show again what a Run did right before the app was closed. No Auto plays on such a Save (ADR 0091), and the block says when its Save is one kept from before.
- The switches and the goal are those of the Auto in the Queue; while it is off, those the player set on its page, which the view tells the main process at its start.
- A Cog hunt (ADR 0083) counts as on while it is in the Queue, as on the Construction page: trash, board and collecting are then its, and not due. The end of a hunt's Run covers these three as an Auto's Run does, less what it never did. The hunt's switch changes nothing there until the Daily plan plays the hunt; from then on, with the switch on, only Jewel Cogs make collecting due.
- The times of a Save count from when the app first had its game data, not from when the same data came again. The pages count from the last time.
- The Sushi Station's step is due when no Cycle that ran to its sleep has started since the last daily reset (`src/shared/sushi/due.ts`): one that the reset came into counts for the day before (#675). The two clocks can be seconds apart, so a Run that starts right at the reset may count for the wrong day; right before it, that only plays the step once more. The other three Daily steps are due when their Auto's rule says so, as many times a day as that is; that a step is played once each Game day is for the Daily Auto to keep.
- **The Daily plan goes by the published list** (#675): it decides nothing while the list is being worked out, failed, or is by a Save kept from before. Due: the Auto is asked. Not due by the Save: the step counts as done, but not while something else of its Script is in the **Queue**, as that can leave work. Not due by what a Run did (`isByRun`): the plan waits for a Save that shows it, as that Run can have been of the day before. Not known: the plan waits for the list by a later Save; when that cannot tell either, it goes on with the next step and comes back once the list can tell. That a Run of the plan did a step is in the day's record, from what the Run returned, not in the list.
- The list counts as updating too while a plan is made that an entry needs to tell.
- **A visit** (#676, `src/bun/daily-auto/`) starts when the published list has a short entry due, by the same rule as for the steps: never while the list is being worked out, failed, or is by a Save kept from before. It plays what is due at its start and still is, one Run for each Script with the jobs of its entries together. It asks for nothing while the Queue is paused. A visit that waits in line is taken back when its entry is not due any more, is switched off, a new Game day begins, or the list fails or has not answered for 15 minutes.
- **A short entry names its Daily step.** While that step is on and not over this Game day, the entry does not come by itself, as the same screen would be opened twice; in the last half hour before the reset it does, and also when the list cannot tell of the step. A failed step is over for this. So "between two Runs of a step that says more today" is for the entries of other steps.
- **A visit starts no Auto.** It uses the one that is in the Queue, also a held one, and only once the window has told that Auto's settings in this app start and they are the ones it runs with. An Auto that came back with older ones waits until its page is opened, which sets them right. An entry whose Auto is off says so. It also waits while something else of its Script is in the Queue, so that it does not get in the way of a hunt.
- **Bounds of a visit.** The gap can be set from 5 to 240 minutes. After a visit the next Daily step goes before another visit. A failed entry, or one its Auto refused (a result with `jobs` that leaves it out), waits until the time at which the Auto comes back. After 3 Runs in a row that did not do an entry it is left for the Game day, unless a Save showed it as not due in between. One Game day has 100 visits at most. A Run that a pause or a freeze stopped comes again once.
- All entries start switched off (`startsOn` in the table) until their live check.
- The first new entries expected: Alchemy's Particle upgrades (its own map decides them), then claiming the CLAIM GP sign once the first four steps work. How that sign shows in the Save is not known.
