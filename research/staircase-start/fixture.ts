// #397: soak 13 Cycle 9's Board after its Arrangement, with `n34` Tier 34 sushi (17 live).
import { defaultContext, parseBoard, withSushi } from "../../src/shared/sushi/board";
const r35 = Array(15).fill("35").join(" ");
export const live = parseBoard([
  "64 64 64 64 64 64 64 64 64 64 59 58 57 56 55", "54 53 52 51 50 49 49 48 47 46 45 44 43 42 41",
  "40 39 38 37 36 35 35 35 35 35 35 35 35 35 35", r35, r35,
  "35 35 35 35 35 35 35 35 34 34 34 34 34 34 34", "34 34 34 34 34 34 34 34 34 34 # # # # #"]);
export const ctx = defaultContext(64, { wind: true, comboMeter: true });
export const fixture = (n34: number) =>
  withSushi(live, new Map(Array.from({ length: 65 }, (_, k) => [35 + k, 35 + k >= 100 - n34 ? 34 : 35] as [number, number])));
