# A held Burst stops where it and the next Burst gain the most

_Amended by ADR 0121: the **Burst** and the next one's forecast both Merge the highest pair first; the stop stays._

_Amends ADR 0039, which plays a held **Burst** until a plan makes no **Merge**. #354 of map #323._

Under the **Fill hold**, **Auto** plays each held **Burst** Combo first (ADR 0039), but no longer to its last plan. Before the **Burst** starts, the forecast that picked the **Arrangement** splits it into plans. For the end of each of the last 8 plans, **Auto** forecasts the next **Burst**. That forecast runs on the **Board** the plan leaves, cooked full at the **Cook tier**, in the descending **Arrangement**, Combo first. The **Burst** stops at the plan end where its own lift **Progress** so far plus the next **Burst**'s forecast lift **Progress** is highest. A tie goes to the longer **Burst**. The forecasts run in a worker while the **Burst** plays (ADR 0014). Everything else stays: the **Consolidation**, the park and the Cooks.

## Why

The station's **Progress** is the **Wind** lifts near the **Tier limit**. A lift of a T58 sushi adds 2^57, about 1.4e17. A lift of a T45 adds about 2e13, nothing beside it. So a **Burst** is worth what its chains lift at T55-T59, and that takes a staircase from the **Cook band** up to the **Tier limit** in the chains' path.

A held **Burst** played to its last plan climbs that whole staircase. Its last plans Merge the pairs its climb made into single sushi at T54-T60, for **Combo** points and little **Progress**. The **Board** it leaves has one sushi of each **Tier** from about T52 up and nothing between the **Cook band** and T52. The **Tier limit** (58) stops any chain above it, so no pair forms up there. The next fill adds only **Cook band** sushi, and the next **Burst** climbs from T35 to about T50 and stops. That **Burst** rebuilds the staircase, and the one after it reaches the top again.

That is the low **Burst** of soaks 9 and 10. Soak 10's run log shows it in the parked **Board** before each of its 4 low Cycles. Before C3 the high sushi were T52-T60, one of each, and nothing from T39 to T51. Before C6 nothing lay from T41 to T53, and before C9 nothing from T41 to T52. The **Boards** before the high Cycles held a staircase from about T40 to T58. Played as it is today, the rhythm repeats in simulated held Cycles from the 9 recorded **Boards**: 28 of 102 **Bursts** are low. It is the same under Priority Auto's objective (more often there), so Combo first is not the cause. The fill, the **Arrangement** and the **Cook band** play no part: the staircase is gone before the fill starts.

## Measured

The tools are on the throwaway branch `research/burst-rhythm` (71be34a): `cycle.ts` and `summary.ts`. They run an hour of arranged held Cycles from each of the 9 complete recorded **Boards** of #324, on main ac8f1e7, as ADR 0039 measured them (64 s a Cycle, 0.82 s a **Merge**, 1.76 s a **Cook**), scored by ADR 0038's yardstick at 4.33e18/h. `TRACE=1` prints each **Burst**'s top lift and the **Board**'s Tiers T40 and up before and after it. Main is the Combo record **Priority**'s objective in every held **Burst** (`comborec`). It reproduces ADR 0039's numbers exactly.

| option (9 **Boards**, means)          | Progress/h | Knowledge/h | record gain/h | yardstick/h | geo-mean vs main                | wins | best Combo | Cycles/h | **Bursts** past 26k | low **Bursts** (top lift under T56), after the first 2 |
| ------------------------------------- | ---------- | ----------- | ------------- | ----------- | ------------------------------- | ---- | ---------- | -------- | ------------------- | ------------------------------------------------------ |
| main: every held **Burst** to its end | 7.87e18    | 1.10e19     | 4.58e18       | 2.35e19     | 1.00x                           | –    | 40,934     | 12.9     | 77 of 120 (64 %)    | 28 of 102                                              |
| **the two-Burst stop** (`look1`)      | 1.89e19    | 2.23e19     | 6.08e18       | 4.73e19     | 2.51x Progress, 2.14x yardstick | 9/9  | 43,255     | 15.7     | 132 of 147 (90 %)   | 1 of 129                                               |

- **The low Bursts go.** A low **Burst** lifts about 2e15-9e15; a **Burst** that reaches T58 lifts 0.3e18-1.7e18. Main has 28 low ones in 102 after the first two. The stop has 1 in 129. The first two **Bursts** of each run start from the recorded **Board** and are low in both.
- **The median Burst doubles,** from 5.8e17 to 1.16e18 of lift **Progress**, and every **Burst** but the first few tops out at T58-T59.
- **Cycles are shorter.** A cut **Burst** frees fewer **Slots**, so the fill has fewer **Cooks**. That gives 15.7 Cycles an hour against 12.9, with about the same **Merges** an hour (1,005 against 1,072).
- **The Combo does not suffer.** The best **Combo** in an hour is 43,255 against 40,934 (mean of 9), because more **Bursts** start on a staircase.
- **Plans cut:** 3.4 per **Burst** on average. The count ranged from 0 (14 **Bursts**) to 7 (1), most often 3-5.
- **Every Arrangement or one.** Using all three **Arrangements** in the next **Burst**'s forecast (`look`) gave the same **Bursts** on 2 of the 4 **Boards** run both ways. On the other 2 the cheap forecast won by 1 % (19-20) and lost by 14 % (14-44). It plans in about half the time.
- **Cost:** about 8 s more planning per Cycle in the bench (19.3 s against 11.1 s a Cycle), for 8 **Burst** forecasts.
- **Priority Auto's objective in every held Burst** (3 **Boards**) has the rhythm too, more often: 17 low **Bursts** in 39 against 9 in 40. So the rhythm does not come from Combo first.

## Considered Options

- **Play every held Burst to its last plan** (main, ADR 0039). Rejected: about one **Burst** in four makes about 1/300 of the others' **Progress**, and the stop gives 2.51x the **Progress** per hour.
- **The two-Burst stop with every Arrangement in the next Burst's forecast** (`look`). It plays the same **Bursts** as the chosen rule on 2 of the 4 **Boards** run both ways, at about twice the planning. On 14-44 it won by 1.16x and on 19-20 it lost by 1 %. Worth measuring again if the worker has the time to spare.
- **The two-Burst stop, the descending Arrangement only, over the last 8 plan ends** (`look1`): chosen.
- **A fixed rule**, such as "stop when a plan lifts nothing above T50". Not measured. The plans cut vary from 0 to 7 per **Burst**, so a fixed rule would cut some **Bursts** too early and others too late. The forecast decides per **Board**.

## Consequences

- A held **Burst** ends with sushi it could still Merge, so its own **Combo** is lower. The best **Combo** an hour still rises, because the next **Bursts** start higher. The stop does not weigh the record, so a **Burst** forecast to pass the best **Combo** may be cut under it. The hour's best **Combo** was lower on 4 of the 9 **Boards**, by at most 8 % (19-30: 41,966 against 45,800), and higher on 5. The build (#356) measured keeping a **Burst** whole when the **Arrangement**'s forecast passes the best **Combo**, on the 3 **Boards** whose record suffered most (19-30, 19-20, 14-57). It lowered the yardstick on 2 of them, by 14 % and 26 %, and raised it by 0.5 % on the third: 3.69e19 an hour against 4.23e19 (mean of 3). It brought the low **Bursts** back, 9 of 49 against 2 of 50, and raised the best **Combo** on only 2 of the 3. So the stop does not weigh the record.
- Those sushi count as **Unreached sushi** if the Wind could lift them. #331 gets a new reason for them: "kept for the next Burst".
- The stop needs 8 **Burst** forecasts per Cycle, about 8 s of planning in the bench. That is too long for one go on the Bun main thread, so it runs in a worker (ADR 0014). It can start when the **Burst** starts, while the first plans play, because the stop comes near the **Burst**'s end: it cut 3.4 plans on average.
- As built (#356), the forecasts run in a second planning worker of their own, so the **Burst**'s re-plans never wait behind them. A **Burst** that reaches a plan end the stop weighs while the forecasts still run waits there for them, rather than play past a stop it may pick. Such a wait can outlast the Combo window, so the **Burst** goes on after a "Burst ended" with its **Combo** counted from 0; it comes only where the stop's first weighed plan end comes before the forecasts are done, as in a **Burst** of 8 plans or fewer. A held **Burst** that was not arranged has its forecast planned in that worker too, on the **Board** as read. The live **Burst** counts its plans from its start, across a "Burst ended"; a stop at the forecast's last plan end cuts nothing, and the **Burst** plays on while its plans Merge. A forecast that fails leaves the **Burst** to play to its end, with a warning.
- Rerun in `research/burst-rhythm/cycle.ts` with the shipped code (`built`: the plan ends of the **Arrangement**'s forecast, as Auto has them, where `look1` split the **Burst** as played). On all 9 **Boards** it gave 2.46x main's **Progress** an hour and 2.14x the yardstick, winning on all 9, against `look1`'s 2.51x and 2.14x. Per **Board** it ranged from 13 % under `look1` (15-06) to 21 % over it (14-44), and on 3 **Boards** it played the same **Bursts**. No low **Burst** came after the first two: 0 of 128.
- The forecast cooks the next fill at the **Cook tier**, with no Cook bonus. The **Board** the next **Burst** really gets differs a little; the stop does not depend on it.
- The **Arrangement** pick still forecasts the whole **Burst**. Picking it with the stop applied is left for later measurement.
