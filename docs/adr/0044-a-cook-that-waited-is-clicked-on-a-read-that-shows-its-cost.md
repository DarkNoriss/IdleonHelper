# A Cook that waited is clicked on a read that shows its cost

_#347, from the #244 soak 7 (Run `20207bfa`, main a69a9a4). Amends ADR 0041._

Under the **Fill hold**, a **Cook** whose fuel **Auto** waited for reads the fuel line again after the wait, and is clicked only on a read that shows its cost (`fuelAtLeast(shown) >= cost`). When that read shows less, the clock counts from it, waits for the cost plus `READ_FUEL_MARGIN`, and reads again. After `COOK_CHECK_READS` (3) such reads, or on a line that does not read, the clock alone decides, as in ADR 0041. A Cook that needs no wait goes as before.

A **Cook miss** is now sorted by the fuel at the click, not the fuel after the 1.5 s wait:

- A click on a read that showed the cost is a **lost click**.
- Otherwise the miss's read, less the clock's generation since the click, is taken as the fuel at the click. At least the cost means a lost click. Under it, the miss is a **short Cook**, and it may teach the pace as before.

## Why

Soak 7 had 34 misses in 811 Cooks, all logged "the click was lost". Soaks 4-6, before ADR 0041, had 2-4 each. The Frames and the log show that most were short Cooks, not lost clicks.

- **The game pauses about every 30.5 s.** The fuel on screen grows more slowly over one interval of the dense Frames each half minute. Normal growth was 1.9-3.2B/s. The slow intervals were 0.79B/s at 03:17:50.7-51.7, 1.48B/s at 03:18:21.5-22.5 and 2.07B/s at 03:18:51.2-52.2 (local times). Each one lost 0.8-1.3B of generation, 10-16 % of a Tier 35 Cook (8.39B). Fitted over the whole soak, the misses fall on a period of 30.52 s with one phase: 31 of 34 sit within ±3.5 s of it across 47 minutes and 10 Cycles. Auto's loop restarts every Cycle, so the period comes from outside it. That it is a game timer (for example a save tick counted in frames) is a `guess`.
- **ADR 0041 reads right after the previous Cook.** That is when the clock falls under cost × 1.3. The wait that follows spans a whole Cook's fuel (about 3 s), and it fits about 10 times into each 30.5 s. So one wait in every period holds a pause. The pause takes more than the 5 % margin, and that Cook is clicked short. Before ADR 0041 the 30 % margin covered it.
- **The miss test was biased.** It read the fuel after the 1.5 s wait, when the screen had gained 3-4.5B, about half a Tier 35 Cook. So every short Cook in the fill read as "lost". In all three dense-Frame misses, the pause lay in the wait before the click, and the click came before the screen reached the cost. For the miss at 03:18:24, the fuel crossed 8.39B at about 24.1 s and the click was at about 23.9 s. Each miss has a pause, and no other miss came in the dense window.
- **Not a lost click, nor a screen that leads.** Away from the pauses, Cooks clicked with the screen just over the cost all showed sushi (for example 8.34B at 03:17:57.7 Cooked by 58.7). The new fuel read happens about 3 s before the click, so it does not collide with it. Cycle 1 has one miss at 9.1B for a 2.50e9 cost, a fuel that even a pause cannot bring under the cost. It is the only likely lost click in the soak.

A read after the wait sees what the pause took, so the click never goes short on a line that reads. The read costs a capture of 30-270 ms. Under the Fill hold that time does not slow the Cooks: the fuel it adds stays in the bank and shortens the next wait. A pause now costs a short extra wait and a read, about 0.5 s, against about 2 s for a miss.

## Considered

- **Raise `READ_FUEL_MARGIN` to 0.3.** Rejected. It covers a pause only while one takes less than 30 % of a Cook. At Tier 33 a pause took about 22 %. It still clicks on a count, not on the screen.
- **Read just before every Cook, not right after the last.** Rejected. Moving the read loses the base the long wait counts from. A line that does not read would then wait twice.
- **A shorter `COOK_WAIT_MS` (for example 0.6 s), then a resend.** Not taken. Misses should now be rare, and how long a cooked sushi takes to show is not measured. A late sushi plus a resend Cooks twice.

## Consequences

- One more capture per Cook that waited, usually one; a pause in the wait adds one or two.
- `paceAfterMiss` again hears the short Cooks a read cannot see (a line that does not read).
- Live acceptance: in a 10-Cycle soak, no "showed no sushi" line inside a fill comes on the 30.5 s period. Any "lost" miss names the read the click went on.
