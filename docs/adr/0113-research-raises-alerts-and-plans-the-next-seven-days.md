# Research raises alerts instead of playing by itself, and plans the next seven days

_#781. Supersedes the **Investment** of ADR 0056 and 0054 (the 30-day **Lens** and **Grid shape** plans, planned again every day) and rules 8 and 9 of ADR 0112 (the retry times, the day's hold, the lower rate "on purpose"). The **Buy order** of ADR 0054, the score by which it buys **EXP squares**, and all that ADR 0112 says on the safety of a drag stand._

**Research Auto** goes. The **Research page** has one **Script** job each for the **Observations**, the **Grid squares**, the **Lenses** and the **Grid shapes**, started by hand. The dashboard says when one of them is worth a start. Nothing in the app moves a **Lens** or a **Grid shape**, spends a **Research Point** or rolls for an **Observation** by itself.

The owner decided it (#781):

> we should completly opt out of the auto, page should have scripts, ready for manual start, each script should have the begining step to go to t7 town for the research station, and should not care what we did previosly

> our page should not be autoamtic, we will later add general auto in dashboard, that will work base on dashboard alerts, so when we put "lenses needs move" it will point to our script that moves it

## Alerts

A **Dashboard alert** is plain data: its id, its words, and the **Runs** that clear it, each as a Script id with its args, in the order to play them. Whoever starts Scripts from alerts later needs to know nothing of Research. The main process works them out in the Research planning worker at every new **Save**, and again when a Script learned something the **Save** does not show. Until then the dashboard says "checking".

1. **Research Points to spend**: a point is free, and a **Grid square** can take it.
2. **Lenses or Grid shapes need a move**: another layout earns at least 2 % more over the next 7 days. It names the part that moves, or both, and the present gain. **Raised at 2 %, it stands until the gain is below 1 %**, so its text can say 1.8 %.
3. **Observations**: a roll is left today, and a missing **Observation** can be reached.

An alert is raised only when its Runs can clear it. A point that no square takes, or sparkles that did not come into view today, raise none: a player would start a Run for nothing, and a general Auto would do so for ever. After a Run moved, bought or rolled, its alert waits for a **Save** written after that.

## The best layout

The best layout is the one that earns the most Research EXP in the 7 days from this **Save** when it is **placed once and left alone**, with the **Insight** that grows on the way. The alert and both Scripts take it from one function, so what a Script places is what the alert measures against. Left alone, and not planned again every day, because nobody moves the **Lenses** in between now.

It is searched by playing forward: from the present layout and from two planned ones, one **Lens** is moved or two are swapped as long as the 7 days earn more. Starting from the present layout, the search never finds a worse one, and right after a Run it finds nothing.

A prototype on the known account (branch `prototype/research-seven-days`; modelled, not played):

- The best layout earns 5.3 % more in 7 days than the present one, and three of four starts led to the same total. The search from the 30-day plan did not: it stuck at 14 % less.
- One search takes about 1.6 s, so it runs in the worker only (ADR 0014).
- Placed once, the layout stays within 2 % of the best for about 6 days. After that a new plan gains 1.8 to 2.5 %, up and down from one **Save** to the next.

## Considered

- **A plain 2 % limit.** Rejected: from about day 6 the gain swings around 2 %, and the alert would come and go.
- **The 30-day forecast on the Research page**, or a 7-day one. Removed: it counted on **Lenses** planned again every day. Each row says what its move gains in 7 days.
- **Until the next Research level**, not a week. Rejected: that time changes with every **Save**.
- **The 7 days planned again every day**, as ADR 0056 did over 30. Rejected: it counts on moves that nobody makes.
- **Alerts as rows of the Due list.** Rejected: the **Daily Auto** plays those (ADR 0092), and nothing plays an alert yet.
- **An Additive part kept on disk for the alert.** Not needed: on the known account the best **Grid shapes** were the same with the part measured and without (0.46 % against 0.42 %).

## Consequences

- The first days no longer cost EXP. What an **Investment** gained after a month (+30 % at day 30, modelled) is given up.
- The **Grid squares** are still bought by the 30-day score: a bought square stays for good.
- A Run plans anew. What stays between Runs is only what a **Save** cannot show yet: when the last drag, buy or roll was sent, and a roll with no answer. It makes a Run wait for a newer **Save**, and plans nothing.
- That an alert stands is not kept over an app start: between 1 and 2 % it is gone after one.
- The **Runs** of an alert hold only args that anyone can pass as they are, so the `buy` job plans its own list.
- A Script that fails is not tried again. The next **Save** raises its alert again when it is still needed.
- The Research step leaves the **Due list** and the **Daily Auto**. An entry of Research Auto kept from an earlier version is never started.
