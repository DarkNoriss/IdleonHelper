# A Cook miss the read cannot sort is filed as neither

_#293, from the #244 soak 10 (Run `473fb8ed`, main ac8f1e7). Amends ADR 0044 and 0046._

A **Cook miss** is sorted by the fuel at the click. When the click went on no read that showed the cost, the fuel at the click comes from the read after the miss, less the generation since the click. That generation is no longer taken as a single number. It is a range:

- **At most** the formulas' generation counted since the click (the clock's, at a pace of at least 1). The game gives no more than the formulas. So the read less this is the **low** end.
- **At least** that less what the game's pause about every 30.5 s (ADR 0044) and its drift may take: `GAME_PAUSE_MS` (1000 ms) of the span, plus `STALE_FUEL_DRIFT` (0.1) of it. The read's upper end (the number shown plus its last digit's place) less this is the **high** end.

The low end at the cost or over is a **lost click**. The high end under the cost is a **short Cook**, and it may teach the pace as before (PR 310). In between, the read cannot tell. The miss is then filed as neither. It teaches no pace, the clock counts from the screen, and the Cook goes again when that count covers its cost, as both other paths already did. Its log line gives the range, the clock's count, and the generation since the last fuel read.

Every read the stale-count rule of ADR 0046 causes now logs the clock's count, the screen's number, the generation counted since the last read, and the clock's difference from the screen as a share of that generation. A short Cook's miss line also gives the generation since the last fuel read. So `STALE_FUEL_DRIFT` can be tuned from a plain Run log.

## Why

Soak 10 had 1 miss in 787 Cooks: Cycle 4, 08:04:20, r5c9, Tier 34. The Cook went with no wait and no read. The clock counted 6.02e9 for a cost of 4.58e9, 1.31 times the cost, and its lead was too small for the stale rule to read. The miss's read, about 2 s after the click, showed 13.5B: 2.9 times the cost. Auto took about 8.9e9 of full-pace generation off it, put the fuel at the click near 4.5e9, within 2 % of the cost, and filed the miss as short.

- **The read 2 s later cannot tell.** At Tier 34 the fill generates about 4.4e9 a second, a Cook's cost each second. A pause of a third of a second in those 2 s turns that 4.5e9 into a fuel over the cost. Soak 7's Frames measured pauses taking 0.8-1.3B at 1.9-3.2B/s, up to about 0.5 s of generation. Under the new range the soak 10 miss is 4.5e9 to about 10e9 at the click: neither.
- **The sort matters only for the pace and the log.** A lost click and a short Cook already both went again on the screen's fuel. Only a short Cook taught the pace. A pace taught from a lost click would slow the clock for every later Cook. A label that guesses misleads the next soak's reading of the log, which is how this issue has been worked.
- **A miss costs about 2 s, if it is noticed and the Cook goes again.** One in 787 Cooks is under 0.01 % of a fill's time. Catching it before the click would cost a read on Cooks that do not need one. ADR 0041 and 0046 reject that.
- **`STALE_FUEL_DRIFT` was a guess with no data to tune it.** Soak 10's log could not say how far the clock had run from the screen at any stale read. Those reads are about one per Cycle, mostly the first Cook after a Burst, so a line each is cheap.

## Considered

- **Keep sorting by the single number, with a margin.** Not taken. A fixed margin is either too small at a high generation, where 2 s is two Cooks, or too large at a low one.
- **Read the fuel sooner after a click.** Not taken. It is one more capture on every Cook, to sort a miss in about a thousand.
- **Raise `STALE_FUEL_DRIFT` now.** Not taken. The soak 10 miss may have been a lost click, and the stale reads are not yet logged. The new lines settle it on the next soak.

## Consequences

- At a high generation most misses that went on no read will be filed as neither. That is the honest answer. A short Cook that is filed as neither teaches no pace, so the pace learns more slowly. It matters only when the fuel line does not read (ADR 0041).
- `GAME_PAUSE_MS` is a `guess`: about twice the longest pause measured.
- Live acceptance: the next soak's misses that went on no read are filed as neither or as lost, unless the read clearly shows the fuel short. Each Cycle logs its stale-count reads, so `STALE_FUEL_DRIFT` can be checked against the drift they show.
