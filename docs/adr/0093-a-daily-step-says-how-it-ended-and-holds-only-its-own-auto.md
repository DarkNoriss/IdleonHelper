# A Daily step says how it ended, a failed one holds nothing up, and each Auto waits only for its own step

_#618, #626 and #619 of map #615. The four Autos return how their Run ended (#672) and the Daily Auto goes by it (#675). Still open: the limit on waiting for a frozen step, and a plan that a block carries past the reset (#677). Builds on ADR 0090, 0091 and 0092._

The **Daily plan** has to get through the day with nobody watching, beside Autos that look for work of their own all day. Three rules follow from that.

## How a step ends (#618)

A **Run** that the **Queue** calls completed may have done nothing: the Autos catch their own failures. So each **Daily step** says how it really ended:

- **done**;
- **nothing due**, with the reason. It counts as done and sends no input;
- **failed**, with the reason. An Auto that could not tell what is due, for want of a **Save**, counts here and not as "nothing due".

A step can also say **more today**: this Run is over and the step is not. Its item comes back at the time it asked for and goes first in line then; the next step waits until it has ended. The hunt needs it (ADR 0094). How often is the step's own limit, never the plan's.

A step can also say that **the character is away**: another Auto has it off its map, so this Run did not begin the work (`away`, #758). No Script says so since ADR 0111. That is no failed try. The step waits, the other steps go on, and it is asked for again when its Run said. Unlike "more today" it holds nobody up and does not go first.

- **Its Auto stays held between the asks**, as the step has not ended, also when an earlier Run did a part of it: an own look of the Auto would race the plan's ask.
- **The number of asks has no cap.** When the other Auto never brings the character home, the step is asked for every 5 to 60 minutes until the new Game day, or by the button's plan until that plan ends: 4 hours after the press at the latest, and sooner when no Run of it could start for 30 minutes (ADR 0091). Such a Run sends no input for the step's work.
- **An Auto that is taken out meanwhile stays off** (ADR 0091): its step is skipped, by the button's plan too. Turning the Daily Auto on and switching the step on ask for a waiting step at once. So does "run today's now", when it can be pressed: while a plan plays and only such steps are left, the button is disabled, and the step is asked for when its Run said.
- **"Did not begin" is not always "did nothing".** Minehead can finish a game that stood before it finds the character away. The Due list takes an away Run for none, so it does not show that game as finished until the next Save.

A failed step is noted and the next one runs. After the last step each failed one is tried once more, unless it says that another try today is not safe. After that it is left to its Auto's own waits, and the day says "failed".

A long step is never cut off from outside: a cancelled Run leaves the character where it stands. Each step has its own limit and ends where that is safe. The plan only shows that it is late. Only the player ends the plan (ADR 0091).

## A freeze (#626)

- **The step that starts over is waited for once.** Its **Queue item** goes first in line by itself, and the plan goes on when it has ended.
- **When the game freezes under it again, the step counts as failed** and the next one runs. The one more try at the end is left to it.
- **A block that lasts past the next daily reset drops the old plan.** The new day's starts from its first step. The same holds for a plan that is still going then for another reason, once the Run in progress has ended. What was not played is noted as such.

## The Autos beside it (#619)

- **Each Auto is held only until its own step has ended**, failed or not. From then on it takes turns in the Queue as before, and its next look counts from there. The next Daily step still goes first whenever the game is free.
- **Held means its own looks.** A short entry of a held Auto is still played (ADR 0092), and other Queue items, such as the one-use modes, take their turns as before.
- **Turning the Daily Auto on also starts the Autos of the steps that are on**, for the rest of the day too. One that is in the Queue already is used; there is never a second.

## Considered Options

- **Stop the plan at the first failure.** Rejected: one lost click at 03:15 would cost the whole day.
- **Try a failed step again at once, up to a limit.** Rejected: the others could wait for hours.
- **A freeze ends the plan for the day.** Rejected: one freeze would cost every step left.
- **Wait for the frozen step for as long as it takes.** Rejected: a step under which the game keeps freezing would hold up the rest.
- **Hold every Auto until the whole plan is over.** Rejected: the Sushi Station would stand still while Research and Minehead play.
- **Hold nothing.** Rejected: Minehead Auto looks at the reset by itself and could play before the hunt is over.
- **The Daily Auto replaces the Autos' own looks.** Rejected: the Sushi Station can play Cycle after Cycle, which one step a day does not replace.

## Consequences

- The Sushi Station waits for as long as the hunt takes, about 60 minutes at most. If it plays back to back, that is **Progress** lost each day.
- The Autos return how they ended beside when they come back (`AutoResult`, #672). A Run that did some jobs and could not tell what is due for another, for want of a **Save**, says failed: not all of it is done. A Minehead buy that could not be planned is no such job once the tries are played. When the Auto comes back does not follow from this.
- As built (#675), "held" is asked by the Queue at each turn (`isHeld`): a held item runs only when it was asked for. An Auto at work when the plan starts is not cut off, and the plan waits for it before it decides on its step. The same goes for one that was told meanwhile to end with its last **Run** (ADR 0117): the plan waits while either of the two **Runs** is in progress, though not when the Queue is paused or Blocked between them. Another item of the Script that runs, such as a hunt, is not waited for in this way (below). Nothing is held before a Save has told the Game day, nor while the list cannot be worked out.
- **The hold has a limit of its own**: a worker that hangs leaves the list "updating" without end, and the Save the plan waits for may never come. After 15 minutes in which the list could not tell of the next step, the Autos are let go and the block says so. The game's Saves reach the app about every 5 minutes, so three did not help then. The plan asks for nothing meanwhile and goes on, with its holds, once the list tells; a new Game day holds anew. The limit is here and not a timeout in the list, as it covers every reason to wait. An Auto that the button put in the Queue stays held.
- Between two steps the plan waits for the Due list's next answer. So that the next step still goes first, the Autos of all steps wait up to 10 seconds for it; another Queue item can go before it.
- The one more try is left out when the list says by then that nothing is due, and when the Auto left the Queue with its failure: it is off then (ADR 0091).
- A Run whose result names `jobs` that are not all of the step's (`AutoResult`; a row that says "all" is met only by a result that names none) did not end the step, whatever its `work` says. That is a part and no failure, whether or not something else of the Script is in the Queue: an Auto that tries again does only the jobs that failed. The step waits, and the plan goes on. Unless something else of the Script is in the Queue (below), it closes only when a Save that came more than 10 seconds after that Run shows it not due, never by an older one or by what a Run says; what is switched off after the part closes with the next Save too. A Run that took on none of the jobs counts as failed and gets the one more try, unless something else of the Script is in the Queue.
- **Something else of a step's Script in the Queue holds up only that step** (#676). A hunt can be there for hours. A step that is not due, or whose Run did a part, waits for it, and the plan goes on with the next step; it comes back to it at every change of the Queue and every answer of the list. A step that is due is asked for all the same; after a Run that did a part only when a later Save has it due, and 15 minutes later at the soonest, as what is left can be the other item's work. The same goes for a part with nothing else in the Queue. Once the other item has left the Queue, the rest is asked for at once if it is due, without a later Save or the 15 minutes: after a hunt it should come soon. After 3 such Runs in a Game day the step is left for the day, with that reason. Its Auto is not held meanwhile, also while another step says more today and after an app start: the step had its turn, and the Queue plays one Run at a time, so the two never act together. When the other item never leaves, the step reads "waiting", with that reason, until the next Game day drops the plan. The button's plan plays its other steps, and then waits for such a step half an hour, unless the player took its Auto out: then the step is skipped (ADR 0091).
- **A step that was asked for and has not started is taken back** when the Daily Auto or its switch is turned off, the player signs out, or a new Game day begins (#676): it could wait behind a long Run. One that a pause or a freeze stopped does not come again either once it is turned off or the player has signed out; its Auto then goes on by itself.
- `mayTryAgain: false` and every other end hold for the one Game day. A `why` is only shown, never matched.
- Asked for the Jewel Cogs alone, Construction Auto says failed while some are left that it could not take, for want of Ulti Cogs or of a free Spare place too: "nothing due" would count as done. It is not "more today", as the Run asks for no time of its own to come back, and the one more try at the end of the plan fits.
- **Taking Jewel Cogs can put off the trashing.** Trash goes only by a **Save** written after the last change to the Cogs. A full **Construction Cycle** that comes after such a Run and before that Save skips the trash, and the next full one comes up to 4 hours later. Its Run says failed. Nothing is lost by it but room for Cogs in the meantime.
