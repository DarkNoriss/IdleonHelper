# Research raises alerts instead of playing by itself, and plans the next seven days

_#781. Supersedes the **Investment** of ADR 0056 and 0054 (the 30-day **Lens** and **Grid shape** plans, planned again every day) and rules 8 and 9 of ADR 0112 (the retry times, the day's hold, the lower rate "on purpose"). The **Buy order** of ADR 0054, the score by which it buys **EXP squares**, and all that ADR 0112 says on the safety of a drag stand. Amends ADR 0111 (when a **Run** with nothing due sends no input), 0112 and 0051 (what is kept of the measured numbers), 0055 (no trip by itself) and 0092 (no Research step)._

_ADR 0120 adds the alerts of the Sushi Station: the **Dashboard alerts** are no longer Research's alone._

**Research Auto** goes. The **Research page** has one **Script** job each for the **Observations**, the **Grid squares**, the **Lenses** and the **Grid shapes**, started by hand. The dashboard says when one of them is worth a start. Nothing in the app moves a **Lens** or a **Grid shape**, spends a **Research Point** or rolls for an **Observation** by itself.

The owner decided it (#781):

> we should completly opt out of the auto, page should have scripts, ready for manual start, each script should have the begining step to go to t7 town for the research station, and should not care what we did previosly

> our page should not be autoamtic, we will later add general auto in dashboard, that will work base on dashboard alerts, so when we put "lenses needs move" it will point to our script that moves it

## Alerts

A **Dashboard alert** is plain data: its id, its words, and the **Runs** that clear it, each as a Script id with its args, in the order to play them, once each. Whoever starts Scripts from alerts later needs to know nothing of Research. The main process works them out in the Research planning worker at every new **Save**, and again when a Script learned something the **Save** does not show. Until then the dashboard says "checking". Every look reads the whole **Save** again, but it plans anew only when something the planners read has changed (see [One plan for one input](#one-plan-for-one-input-660)).

1. **Research Points to spend**: a point is free, and a **Grid square** can take it.
2. **Lenses or Grid shapes need a move**: another layout earns at least 2 % more over the next 7 days. It names the part that moves, or both, and the present gain. Its Runs are the way to that layout, and one job can be in them twice (see below). **Raised at 2 %, it stands until the gain is below 1 %**, so its text can say 1.8 %. A **Loose Lens** raises it whatever it gains (ADR 0114).
3. **Observations**: a roll is left today, and a missing **Observation** can be reached.

**The Research level is the account's** (#795): the highest of any character's, for the alerts, the page, the plans and the Scripts alike. The game gives every character the same EXP and lifts the one in play to the highest level right after a map load, so the others are only behind until they are played ([research.md](../game-data/research.md#one-level-for-the-account)). So no alert and no page says whose level it is.

An alert is raised only when its Runs can clear it. A point that no square takes, sparkles that did not come into view today or whose map could not be selected, and work for a character that cannot teleport to it (a teleport bane, or a form) raise none: a player would start a Run for nothing, and a general Auto would do so for ever. After a Run moved, bought or rolled, its alert waits for a **Save** written after that.

An **Observation trip** gives up what it could not do: one **Observation** when its map or the map on the way cannot be selected, when the character does not get there, when the sparkles do not come into view or when no roll there counts, and all it could go for when no TELEPORT works. **Every give-up lasts until the daily reset**, wherever the character goes, and neither the alert nor the page offers it before. It counts for the character that made the trip: which maps are open is each character's own, so with another one active the alert and the page offer it again (#795). The rolls and the finds are the account's. A sign-out clears all of it, and a Run that still goes on then keeps what it sees to itself: the next account gets nothing of it (#803). No give-up is tied to a map: the trip moves on, so the next **Save** would always free it, and two **Observations** could free each other Run after Run. The cost, accepted: one that would work from another map later that day is not offered again. The player can still start the Script by hand; such a Run tries those given up last. After one the trip goes on to the next, but two in a row where the game does not do what it is sent (the character does not get there, or no roll counts) end it, as each costs teleports. A give-up between them for another reason (a map that cannot be selected, sparkles not in view on the right map) ends the row, since the game did answer (#795). A roll can be counted late: after the third click that was not counted the Run looks for as long again before it gives up. A click that takes the panel away and that the **Save** does not prove taken is one of the three. It proves it only with a readable count below the one before the click, and the three start anew only once the panel shows a lower count too. A daily reset between two **Saves** is known by the game's own countdown, which jumped up, never by our clock.

**A hard cap on roll clicks holds whatever the panel and the Saves say (#795).** At one **Observation**, each arrival sends at most the rolls left at its first click plus three. The whole trip sends at most the rolls left at its start plus three for each **Observation** tried. The count is kept at the one place that sends the roll click, so no path can pass it. At the first cap the Run leaves the **Observation**, at the second it ends the trip, and both say "clicked N times with M rolls left: stop". The **Observation** is given up until the daily reset only when no roll there counted: in that arrival for the first cap, in the whole trip for the second. When rolls counted, it is left for this trip alone and stays due, so the next **Save** can raise the alert again. This happens when the daily reset passes during a trip: the new rolls are more than the cap was made for, and the next Run uses them. A Run ends as failed when nothing was proven done. The click on the HP bars before each mouse move to the sparkles is outside this cap, at most six for each look for the panel; whether it can take a roll is `unknown` live (#803).

**An Observations Run that is completed took a roll or recorded a find of its own.** A find of an earlier Run that a **Save** shows only now is recorded, but is not this Run's work (#803). One that did neither ends as failed and names what it gave up. It also fails when no **Save** says what became of the last roll, when no newer **Save** comes to show an earlier Run, and when rolls that counted stop counting. Every Research Run fails when no **Save** comes after a **Game restart**, and the `buy` job too when no newer **Save** comes to show an earlier Run (#795). The exception is a Run with nothing to do, when the **Save** or the panel shows it (nothing missing or in reach, no roll left): its alert is not up then. A stop stays a stop.

A world map that does not read says nothing of any map, on the way or on arrival. The Run ends as failed, gives nothing up for it, and its alert stands. So **whoever starts Scripts from alerts later must not play an alert again whose Run has just failed**: it waits for a **Save** in which something changed. That is not built here, since nothing plays an alert yet.

**No walk and no click under the world map (#810).** A Run opens the world map to learn where the character is. Told or not, it is seen closed before the desk is looked for, or anything is walked to or clicked for the work. The same holds for one that was open when the Run started, and when a Run fails. Escape closes it. When it stays, MAP is clicked: that this closes it is a `guess`, from one log. After three rounds at most the Run ends with "the world map is still open", keeps a Frame of it and sends nothing more; after fewer when a click on MAP opened it again. The place comes from the world map in every mode, never from the **Save** alone (see [The way to the work](#the-way-to-the-work-815)).

This is in the shared `closePanels`, so it holds from that call on, not for all that a Script does. Before it, Research, Sushi and Minehead look for the message from Lava and click its X when they see it. Alchemy and Construction call it only from their second try to open their screen.

**A Lens outside the Lens panel** is one no Script can take (ADR 0112): only the player can move it. The plan holds it where it is, for the alert, the page and the job alike, so no gain counts on it. The dashboard says it as a **note**, with the kind and the place. A note is not an alert and names no Run, so nothing that plays alerts can go round on it.

**A Save kept from before does not tell the day (#733).** Until the server has sent its **Save**, the app has only the one it kept: from the last app start, or Firestore's own copy. It can be from before the daily reset, whatever time the app gives it. So how many **Observation** rolls are left is then not known, for the alerts and the page alike, also when that **Save** says 0. No alert is raised for them, the page says why, and the dashboard says that its **Save** is a kept one and never "nothing needs you now". Only what a trip read on the panel up to 5 minutes before counts still. The same holds while the connection to the server is gone. The other alerts stand: points and the layout are not of a day. A **Save** can come first and be known as the server's a moment later, so the alerts look again then. One gap is left (#805): when the server's **Save** comes after a kept one, the view first tells the kept one as the server's, so an alert for its rolls can show until the look at the new one is done. The game's own countdown to the reset is not used for this: a **Save** of the server from before the reset still says the rolls of its own day.

## The way to the work (#815)

The `buy`, `lenses` and `shapes` jobs work at the Research station, so each begins by going to the World 7 town, whatever was done before and whatever map the **Save** names. An **Observation trip** does not work there. It begins on the map that the world map names, and goes to the town first only when that names none. The travel helper of ADR 0118 says where the character is and takes it there (`whereAmI` and `travelTo` in `go-away.ts`); Research has no place check of its own.

**A trip that always began in the town was built and rejected.** The owner's "go to t7 town" was said of the Research station. Teleports are limited, and running out gives everything up until the daily reset. From map 305 the way to Observation index 1 would have cost three TELEPORTs in place of one, and index 28 would have left the map it needs and come back. A trip from a map that the world map names now costs what it did before, which a test counts.

AUTO goes off on the first arrival, or before a job at the desk goes on without one. A Run that ends before leaves AUTO alone. The log names each answer of the helper:

| Answer                  | `buy`, `lenses`, `shapes`: the town                               | `observations`: the town at the start, when the map is not known | `observations`: later in the trip                                                                                                                    |
| ----------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `here`, `arrived`       | goes on                                                           | goes on                                                          | goes on                                                                                                                                              |
| `unread`, `unconfirmed` | goes on with a warning: the Research desk is the proof (ADR 0111) | fails, gives nothing up                                          | fails, gives nothing up                                                                                                                              |
| `stayed`, `elsewhere`   | fails                                                             | fails, gives nothing up                                          | fails, gives up until the daily reset all it could go for                                                                                            |
| `closed`                | fails                                                             | fails, gives nothing up                                          | the town: goes on from the map that the world map names, and fails when it names none; the map on the way: gives that **Observation** up and goes on |
| `forbidden`             | fails                                                             | makes no trip: the **Save** says so before                       | the same                                                                                                                                             |

- **What the world map proves ends a job at the desk, what it does not tell does not.** After `stayed`, `elsewhere` or `closed` such a job used to look for the desk all the same (ADR 0111), and walked left for ten seconds on a map that is not the town.
- **A character that must not teleport** (a teleport bane, or a form) works at the desk only when the world map says that it is in the town. When that look does not read the Run fails: here the desk is not tried as the proof.
- **A TELEPORT that showed nothing in three seconds can still be a slow one.** So before `stayed` counts, the world map is asked once more, with no second TELEPORT: on the map asked for, it is an arrival; when it does not read, `unconfirmed`. Only a character seen elsewhere has stayed.
- **An Observation trip needs a map known for certain**, since where the sparkles are depends on the map before. It does not need the town itself, so a character without World 7 keeps its trips.
- **In a trip** the helper also takes the character to the neighbouring map that it stops at: that was a TELEPORT and then a look, and is the same with the helper. The last TELEPORT, to the sparkles, stays `go`. The helper would open the world map there each time, and the trip looks only when the sparkles do not show. The walk by a click stays too.
- **The Research screen opened anew** in the same Run needs no other look: it was open, so the character is in the town.

## The best layout

The best layout is the one that earns the most Research EXP in the 7 days from this **Save** when it is **placed once and left alone**, with the **Insight** that grows on the way. The alert and both Scripts take it from one function, with one input, so what a Script places is what the alert measures against. Left alone, and not planned again every day, because nobody moves the **Lenses** in between now.

It is searched by playing forward: from the present layout and from two planned ones, one **Lens** is moved or two are swapped as long as the 7 days earn more. Starting from the present layout, the search never finds a worse one, and right after a Run it finds nothing.

**The order of the jobs.** Each job places what is best for the other part as it lies, so the **Lenses** once and then the **Grid shapes** once do not always reach the best layout: other **Grid shapes** can want other **Lenses**. The plan therefore walks the jobs in turn, once with the **Lenses** first and once with the **Grid shapes** first, at most four Runs each. It takes the shortest way to the most Research EXP, within 0.1 % of what the present layout earns. The alert's Runs are that way, and its gain is that of the layout at its end. Played once in order, they place it whole.

**One input.** The alert, the page and the jobs plan with the same **Research multiplier**: the parts the app can compute, and nothing for the rest. No rate from the screen and no measured **Additive part** steers a plan, because a Run would then plan by what an earlier one did. A Run still reads both, to check each move by. What it costs is the said gain, not the layout. Modelled on three accounts, the layout and the list of buys were the same as with the true numbers, and the said gain was too high: 6.8 % against 5.8 % on the known account, 36.4 % against 35.5 % with 11 **Observations** found, and 46.2 % against 43.0 % earlier on. So an alert can come somewhat too soon, and the page calls each of these gains an estimate. On another account a layout or a list could differ; none did here.

A prototype on the known account (branch `prototype/research-seven-days`; modelled, not played):

- The best layout earns 5.3 % more in 7 days than the present one, and three of four starts led to the same total. The search from the 30-day plan did not: it stuck at 14 % less.
- One search takes about 1.6 s, so it runs in the worker only (ADR 0014).
- Placed once, the layout stays within 2 % of the best for about 6 days. After that a new plan gains 1.8 to 2.5 %, up and down from one **Save** to the next. This was measured with the true multiplier, before the one input, and is not measured again. By the gain the app says now, the alert comes on day 3 (2.1 %) and stands from then on (1.6 to 3.0 % up to day 14).

### One plan for one input (#660)

The view builds a **Save** again with a new time whenever the connection or a companion says something, with the same game data. The planning worker of the alerts and the **Research page** therefore each keep the last plan with its key: all that the planners are given (the account, the places of the **Grid shapes**, the **Research Points** that only the screen shows) as one text. The same key means the same plan, so none is made, and one on its way goes on. Making the key takes about 0.02 ms, and a look with the kept plan about 3 ms instead of 1.4 s (Sample Save, one run).

- The key is exact. A **Save** in which the character earned EXP or **Insight** has another one and is planned anew, so while the game is played most Saves still are.
- What the planners do not read never hides behind the key: the rolls, the ways, the character and the age of the **Save** are read anew by every look.
- After a Research **Run** the alerts are still judged anew: the look is made again, and takes the kept plan only when the input is the same.
- A plan that failed is not kept: the next **Save** is another try.

## Considered

- **A plain 2 % limit.** Rejected: once it is near 2 % the gain swings around 2 %, and the alert would come and go.
- **The 30-day forecast on the Research page**, or a 7-day one. Removed: it counted on **Lenses** planned again every day. Each row says what its move gains in 7 days.
- **Until the next Research level**, not a week. Rejected: that time changes with every **Save**.
- **The 7 days planned again every day**, as ADR 0056 did over 30. Rejected: it counts on moves that nobody makes.
- **Alerts as rows of the Due list.** Rejected: the **Daily Auto** plays those (ADR 0092), and nothing plays an alert yet.
- **The measured Additive part for the alert and the page**, kept in memory or on disk. Rejected: the alert would then show another plan than the job makes. On the known account the best **Grid shapes** were the same with the part measured and without (0.46 % against 0.42 %).

## Consequences

- The first days no longer cost EXP. What an **Investment** gained after a month (+30 % at day 30, modelled) is given up.
- The **Grid squares** are still bought by the 30-day score: a bought square stays for good.
- A Run plans anew. What stays between Runs is only what a **Save** cannot show yet: when the last drag, buy or roll was sent, and a roll with no answer. It makes a Run wait for a newer **Save**, and plans nothing.
- That an alert stands is not kept over an app start: between 1 and 2 % it is gone after one.
- The **Runs** of an alert hold only args that anyone can pass as they are, so the `buy` job plans its own list.
- A Lenses or Grid shapes Run still goes to the town first. When the last **Save** is sure, or else the newer one it waits for, and nothing has to move, it ends there with no drag: no **Grid shape** goes away and back to measure what no plan needs.
- A rate read on screen is published only once a **Save** has shown where every **Lens** lies. Before that a **Lens** moved by hand would make it a wrong one.
- A plan of the page that a newer **Save** replaces is ended, or never started, so the new one does not wait for it (#795).
- When the plan's worker fails, the page says that it could not be planned. It never plans on its own thread.
- A Script that fails is not tried again. The next **Save** raises its alert again when it is still needed.
- The Research step leaves the **Due list** and the **Daily Auto**. An entry of Research Auto kept from an earlier version is never started.
