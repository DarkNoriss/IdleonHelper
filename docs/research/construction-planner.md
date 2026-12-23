# Research: runs for the Construction planner

For #474 (map #462). The decisions are in ADR 0063 and 0061 on `docs/construction-auto`. Input: a Save of 2026-12-23 through `conv.ts` of #469, not committed. Nothing was laid or trashed in the game.

- `trash.ts`, `trash2.ts`: best board under stricter trash rules, one limit for every shape and one for rows and columns apart. Searches of 4 to 5 s, best of 2 seeds.
- `drag.ts`: changes taken back by what they add per drag. "gain/drags".
- `sweep.ts`: the weights of ADR 0061 over five years, two repeats. Weights are build, EXP, Flaggy.

## t1000

```
K Infinity spare boosted kept 105 of 105  | auto 4:1:1 0.0%  build 0.0%  exp 0.0%  b+e 0.0%
K 12 spare boosted kept 77 of 105  | auto 4:1:1 0.1%  build -0.2%  exp -0.2%  b+e -0.6%
K 8 spare boosted kept 62 of 105  | auto 4:1:1 0.3%  build 0.1%  exp 0.1%  b+e -1.0%
K 6 spare boosted kept 57 of 105  | auto 4:1:1 0.1%  build 0.3%  exp -0.6%  b+e -1.0%
K 4 spare boosted kept 47 of 105  | auto 4:1:1 0.2%  build -0.9%  exp -0.0%  b+e -1.3%
K 3 spare boosted kept 39 of 105  | auto 4:1:1 -3.2%  build -2.0%  exp -0.6%  b+e -1.5%
K 2 spare boosted kept 27 of 105  | auto 4:1:1 -8.4%  build -4.5%  exp -1.5%  b+e -2.9%
K 1 spare boosted kept 14 of 105  | auto 4:1:1 -24.3%  build -10.5%  exp -2.8%  b+e -4.1%
```

## t1150

```
K Infinity spare boosted kept 257 of 257 (cut to 120) | auto 4:1:1 0.0%  build 0.0%  exp 0.0%  b+e 0.0%
K 12 spare boosted kept 99 of 257  | auto 4:1:1 1.3%  build 21.7%  exp 10.1%  b+e 11.6%
K 8 spare boosted kept 81 of 257  | auto 4:1:1 1.8%  build 21.7%  exp 10.1%  b+e 12.2%
K 6 spare boosted kept 70 of 257  | auto 4:1:1 1.9%  build 18.3%  exp 9.7%  b+e 11.2%
K 4 spare boosted kept 55 of 257  | auto 4:1:1 1.5%  build 10.6%  exp 6.6%  b+e 9.0%
K 3 spare boosted kept 44 of 257  | auto 4:1:1 -1.2%  build 7.3%  exp 4.4%  b+e 6.5%
K 2 spare boosted kept 32 of 257  | auto 4:1:1 -7.7%  build 1.3%  exp 2.2%  b+e 2.9%
K 1 spare boosted kept 18 of 257  | auto 4:1:1 -18.5%  build -9.3%  exp -0.7%  b+e -2.7%
```

## a

```
row+col 12 other 12 spare boosted kept 99 of 257  | auto 4:1:1 0.0%  build 0.0%  exp 0.0%  b+e 0.0%
row+col 10 other 4 spare boosted kept 77 of 257  | auto 4:1:1 -0.2%  build -0.4%  exp -0.0%  b+e -0.3%
row+col 8 other 4 spare boosted kept 70 of 257  | auto 4:1:1 0.1%  build -0.1%  exp -0.0%  b+e 0.4%
row+col 8 other 3 spare boosted kept 64 of 257  | auto 4:1:1 0.1%  build -0.0%  exp -0.0%  b+e -0.9%
row+col 6 other 4 spare boosted kept 63 of 257  | auto 4:1:1 -0.8%  build -3.8%  exp -0.4%  b+e -1.1%
row+col 4 other 4 spare boosted kept 55 of 257  | auto 4:1:1 -0.2%  build -8.7%  exp -3.2%  b+e -2.6%
```

## b

```
row+col 12 other 12 spare boosted kept 103 of 258  | auto 4:1:1 0.0%  build 0.0%  exp 0.0%  b+e 0.0%
row+col 10 other 4 spare boosted kept 78 of 258  | auto 4:1:1 0.2%  build -0.2%  exp -0.0%  b+e -1.1%
row+col 8 other 4 spare boosted kept 70 of 258  | auto 4:1:1 0.3%  build -0.2%  exp 0.0%  b+e 0.2%
row+col 8 other 3 spare boosted kept 63 of 258  | auto 4:1:1 -1.3%  build -0.0%  exp -0.0%  b+e -0.7%
row+col 6 other 4 spare boosted kept 62 of 258  | auto 4:1:1 -1.2%  build -4.1%  exp -0.7%  b+e -1.8%
row+col 4 other 4 spare boosted kept 54 of 258  | auto 4:1:1 -0.9%  build -9.6%  exp -3.8%  b+e -4.1%
```

## c

```
row+col 12 other 12 spare boosted kept 175 of 712  | auto 4:1:1 0.0%  build 0.0%  exp 0.0%  b+e 0.0%
row+col 10 other 4 spare boosted kept 106 of 712  | auto 4:1:1 0.7%  build 36.5%  exp 18.5%  b+e 23.0%
row+col 8 other 4 spare boosted kept 96 of 712  | auto 4:1:1 2.7%  build 36.5%  exp 18.5%  b+e 23.7%
row+col 8 other 3 spare boosted kept 85 of 712  | auto 4:1:1 0.4%  build 37.3%  exp 18.5%  b+e 22.8%
row+col 6 other 4 spare boosted kept 86 of 712  | auto 4:1:1 1.6%  build 30.7%  exp 17.5%  b+e 21.0%
row+col 4 other 4 spare boosted kept 74 of 712  | auto 4:1:1 -1.0%  build 22.0%  exp 13.5%  b+e 17.7%
```

## drag

```
auto 4:1:1  seed 1 raw 30.9%/136  1e-9: 30.9%/46  0.0005: 30.6%/39  0.001: 30.3%/32  0.002: 29.7%/28  0.004: 26.1%/17 prune ms 4523 search ms 5247
auto 4:1:1  seed 2 raw 30.9%/137  1e-9: 30.9%/64  0.0005: 30.7%/58  0.001: 30.6%/57  0.002: 29.5%/51  0.004: 24.8%/31 prune ms 5408 search ms 5147
auto 4:1:1  seed 3 raw 30.8%/141  1e-9: 30.8%/63  0.0005: 30.3%/49  0.001: 29.9%/43  0.002: 29.4%/40  0.004: 24.3%/21 prune ms 5550 search ms 5049
b+e         seed 1 raw 27.3%/138  1e-9: 27.4%/47  0.0005: 27.3%/45  0.001: 26.9%/39  0.002: 25.7%/31  0.004: 24.3%/27 prune ms 6679 search ms 5145
b+e         seed 2 raw 27.5%/116  1e-9: 27.5%/46  0.0005: 27.5%/46  0.001: 27.3%/44  0.002: 25.9%/36  0.004: 24.1%/30 prune ms 4160 search ms 5088
b+e         seed 3 raw 27.4%/127  1e-9: 27.4%/42  0.0005: 27.3%/41  0.001: 27.3%/41  0.002: 26.3%/33  0.004: 23.3%/25 prune ms 3422 search ms 5049
build       seed 1 raw 46.7%/137  1e-9: 46.7%/60  0.0005: 46.6%/50  0.001: 45.7%/39  0.002: 44.8%/35  0.004: 42.8%/29 prune ms 2003 search ms 5035
build       seed 2 raw 46.7%/136  1e-9: 46.7%/59  0.0005: 46.5%/51  0.001: 46.0%/47  0.002: 43.9%/36  0.004: 41.3%/28 prune ms 1961 search ms 5032
build       seed 3 raw 46.7%/144  1e-9: 46.7%/59  0.0005: 46.5%/52  0.001: 45.8%/44  0.002: 44.2%/35  0.004: 41.5%/24 prune ms 2986 search ms 5032
exp         seed 1 raw 19.1%/120  1e-9: 19.1%/34  0.0005: 19.1%/33  0.001: 19.1%/33  0.002: 18.6%/28  0.004: 16.9%/21 prune ms 1863 search ms 5023
exp         seed 2 raw 18.8%/131  1e-9: 18.8%/41  0.0005: 18.8%/39  0.001: 18.3%/35  0.002: 17.6%/31  0.004: 14.9%/18 prune ms 5758 search ms 5041
exp         seed 3 raw 17.9%/124  1e-9: 17.9%/39  0.0005: 17.6%/33  0.001: 17.4%/30  0.002: 17.0%/25  0.004: 15.6%/20 prune ms 3528 search ms 5427
```

## sweep

```
expReq check 33272772041423950000 
## owned filled in 1e20 per Flag; L best level; b building levels
rep1 b/e/f 0.01,0.01,1             20th 180 21st 646 22nd 1776 | 30d 0.209 L4489 b102 ; 90d 0.766 L4527 b143 ; 180d 1.83 L4663 b176 ; 365d 4.68 L4850 b210 ; 1095d 23.0 L5194 b261 ; 1825d 49.1 L5372 b285
rep1 b/e/f 0.05,0.25,1             20th 179 21st 637 22nd 1733 | 30d 0.206 L4507 b108 ; 90d 0.761 L4727 b154 ; 180d 1.83 L4928 b185 ; 365d 4.75 L5162 b219 ; 1095d 23.5 L5555 b270 ; 1825d 50.1 L5750 b294
rep1 b/e/f 0.0625,0.0625,1         20th 179 21st 637 22nd 1757 | 30d 0.208 L4494 b116 ; 90d 0.764 L4630 b163 ; 180d 1.84 L4795 b195 ; 365d 4.74 L4991 b230 ; 1095d 23.2 L5338 b284 ; 1825d 49.3 L5517 b311
rep1 b/e/f 0.125,0.125,1           20th 180 21st 651 22nd 1781 | 30d 0.207 L4497 b117 ; 90d 0.752 L4661 b170 ; 180d 1.80 L4847 b205 ; 365d 4.63 L5069 b241 ; 1095d 22.8 L5438 b297 ; 1825d 48.1 L5626 b325
rep1 b/e/f 0.125,0.25,1            20th 183 21st 657 22nd 1819 | 30d 0.203 L4507 b114 ; 90d 0.745 L4719 b165 ; 180d 1.77 L4921 b201 ; 365d 4.57 L5154 b237 ; 1095d 22.3 L5547 b295 ; 1825d 47.5 L5738 b322
rep1 b/e/f 0.25,0.25,1             20th 188 21st 694 22nd 99999 | 30d 0.201 L4503 b119 ; 90d 0.727 L4698 b173 ; 180d 1.72 L4895 b212 ; 365d 4.38 L5127 b249 ; 1095d 21.2 L5512 b309 ; 1825d 44.6 L5706 b338
rep1 b/e/f 1,1,1                   20th 232 21st 862 22nd 99999 | 30d 0.176 L4507 b124 ; 90d 0.596 L4751 b180 ; 180d 1.34 L4968 b221 ; 365d 3.25 L5217 b262 ; 1095d 15.2 L5623 b324 ; 1825d 31.7 L5818 b354
rep2 b/e/f 0.01,0.01,1             20th 181 21st 649 22nd 1784 | 30d 0.208 L4489 b102 ; 90d 0.762 L4527 b143 ; 180d 1.82 L4661 b176 ; 365d 4.66 L4848 b209 ; 1095d 22.8 L5192 b261 ; 1825d 48.8 L5370 b285
rep2 b/e/f 0.05,0.25,1             20th 179 21st 637 22nd 1734 | 30d 0.206 L4506 b108 ; 90d 0.761 L4723 b153 ; 180d 1.83 L4923 b185 ; 365d 4.75 L5157 b219 ; 1095d 23.5 L5550 b269 ; 1825d 50.0 L5745 b293
rep2 b/e/f 0.0625,0.0625,1         20th 178 21st 636 22nd 1755 | 30d 0.209 L4494 b116 ; 90d 0.766 L4627 b162 ; 180d 1.85 L4792 b195 ; 365d 4.75 L4988 b230 ; 1095d 23.3 L5335 b284 ; 1825d 49.4 L5513 b311
rep2 b/e/f 0.125,0.125,1           20th 181 21st 652 22nd 1783 | 30d 0.206 L4497 b118 ; 90d 0.751 L4661 b170 ; 180d 1.80 L4846 b205 ; 365d 4.62 L5068 b241 ; 1095d 22.7 L5438 b297 ; 1825d 48.0 L5625 b325
rep2 b/e/f 0.125,0.25,1            20th 183 21st 656 22nd 1816 | 30d 0.203 L4507 b114 ; 90d 0.746 L4719 b166 ; 180d 1.78 L4921 b202 ; 365d 4.58 L5154 b238 ; 1095d 22.4 L5547 b295 ; 1825d 47.6 L5738 b322
rep2 b/e/f 0.25,0.25,1             20th 188 21st 696 22nd 99999 | 30d 0.200 L4504 b119 ; 90d 0.725 L4701 b174 ; 180d 1.71 L4898 b211 ; 365d 4.37 L5131 b249 ; 1095d 21.1 L5516 b309 ; 1825d 44.4 L5710 b338
rep2 b/e/f 1,1,1                   20th 232 21st 861 22nd 99999 | 30d 0.176 L4507 b125 ; 90d 0.595 L4737 b181 ; 180d 1.34 L4952 b221 ; 365d 3.25 L5200 b262 ; 1095d 15.2 L5605 b325 ; 1825d 31.8 L5800 b355
## 1000 Ultis filled in 1e20 per Flag; L best level; b building levels
rep1 b/e/f 0.01,0.01,1             20th 46 21st 189 22nd 584 | 30d 1.16 L4481 b78 ; 90d 4.14 L4484 b114 ; 180d 9.70 L4493 b145 ; 365d 24.2 L4611 b177 ; 1095d 114 L4922 b227 ; 1825d 240 L5085 b250
rep1 b/e/f 0.05,0.25,1             20th 50 21st 201 22nd 619 | 30d 1.05 L4493 b89 ; 90d 3.73 L4634 b133 ; 180d 8.83 L4820 b163 ; 365d 22.3 L5050 b197 ; 1095d 108 L5437 b248 ; 1825d 230 L5629 b272
rep1 b/e/f 0.0625,0.0625,1         20th 46 21st 190 22nd 585 | 30d 1.13 L4486 b95 ; 90d 4.03 L4501 b139 ; 180d 9.51 L4610 b171 ; 365d 23.9 L4787 b206 ; 1095d 114 L5119 b258 ; 1825d 241 L5294 b284
rep1 b/e/f 0.125,0.125,1           20th 50 21st 203 22nd 630 | 30d 1.06 L4490 b107 ; 90d 3.70 L4547 b159 ; 180d 8.69 L4709 b194 ; 365d 21.8 L4916 b230 ; 1095d 105 L5273 b285 ; 1825d 220 L5458 b314
rep1 b/e/f 0.125,0.25,1            20th 54 21st 216 22nd 675 | 30d 0.965 L4496 b107 ; 90d 3.40 L4645 b158 ; 180d 7.95 L4836 b194 ; 365d 20.0 L5064 b230 ; 1095d 95.6 L5453 b286 ; 1825d 202 L5644 b314
rep1 b/e/f 0.25,0.25,1             20th 54 21st 223 22nd 707 | 30d 0.958 L4497 b116 ; 90d 3.35 L4593 b170 ; 180d 7.73 L4775 b208 ; 365d 19.3 L4996 b245 ; 1095d 91.2 L5380 b305 ; 1825d 192 L5569 b334
rep1 b/e/f 1,1,1                   20th 71 21st 312 22nd 939 | 30d 0.744 L4498 b123 ; 90d 2.45 L4691 b179 ; 180d 5.41 L4903 b220 ; 365d 12.9 L5146 b260 ; 1095d 59.0 L5553 b323 ; 1825d 123 L5748 b353
rep2 b/e/f 0.01,0.01,1             20th 46 21st 189 22nd 581 | 30d 1.16 L4483 b79 ; 90d 4.15 L4487 b116 ; 180d 9.73 L4501 b146 ; 365d 24.3 L4624 b178 ; 1095d 115 L4938 b228 ; 1825d 242 L5102 b251
rep2 b/e/f 0.05,0.25,1             20th 50 21st 202 22nd 623 | 30d 1.04 L4493 b89 ; 90d 3.70 L4630 b132 ; 180d 8.75 L4816 b163 ; 365d 22.1 L5045 b197 ; 1095d 107 L5432 b247 ; 1825d 228 L5624 b272
rep2 b/e/f 0.0625,0.0625,1         20th 47 21st 192 22nd 589 | 30d 1.12 L4487 b98 ; 90d 3.98 L4510 b143 ; 180d 9.40 L4636 b175 ; 365d 23.6 L4817 b210 ; 1095d 114 L5153 b262 ; 1825d 240 L5330 b288
rep2 b/e/f 0.125,0.125,1           20th 50 21st 203 22nd 630 | 30d 1.06 L4490 b107 ; 90d 3.70 L4552 b159 ; 180d 8.69 L4716 b193 ; 365d 21.9 L4924 b229 ; 1095d 105 L5283 b285 ; 1825d 220 L5467 b313
rep2 b/e/f 0.125,0.25,1            20th 52 21st 211 22nd 658 | 30d 0.999 L4493 b104 ; 90d 3.52 L4625 b155 ; 180d 8.21 L4813 b190 ; 365d 20.6 L5038 b227 ; 1095d 98.4 L5425 b283 ; 1825d 207 L5617 b311
rep2 b/e/f 0.25,0.25,1             20th 54 21st 222 22nd 704 | 30d 0.959 L4498 b114 ; 90d 3.36 L4604 b168 ; 180d 7.76 L4789 b207 ; 365d 19.4 L5011 b244 ; 1095d 91.7 L5396 b304 ; 1825d 193 L5585 b333
rep2 b/e/f 1,1,1                   20th 70 21st 311 22nd 941 | 30d 0.754 L4501 b122 ; 90d 2.47 L4680 b177 ; 180d 5.43 L4889 b218 ; 365d 12.9 L5131 b259 ; 1095d 58.9 L5537 b322 ; 1825d 123 L5733 b352
```
