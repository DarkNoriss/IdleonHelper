import { startTestBackend } from "./game/test-backend";
import * as T from "./scripts/_shared/game-text";
import { createFrameGame } from "./scripts/_shared/testing/frame-game";
const b = startTestBackend();
const F = import.meta.dir + "/scripts/world3/construction/frames/";
const g = createFrameGame(b, F + "cogs-shelf-open.png");
for (const n of [
  "boldText",
  "smallText",
  "levelText",
  "headingText",
  "titleText",
])
  for (const V of [150, 170, 180, 185, 200, 212, 235])
    for (const y0 of [108, 109, 110, 111])
      for (let m = 0; m < 4; m++) {
        const q = (T as any)[n]({ x: 256, y: y0 + 95 * m, width: 66 });
        q.fillV = V;
        const r = await g.readText(q);
        if (/\d/.test(r.text)) console.log(n, V, y0, m, r.text);
      }
b.stop();
