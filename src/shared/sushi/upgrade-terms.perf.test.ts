// The shop's decision runs on the Bun main thread between its waits, and the
// first visit with the Fuel cap term makes about 175 of them (ADR 0052), so
// one stays under ADR 0014's 50 ms. A wall-clock bound: `bun run test:perf`
// runs it, not the gate (ADR 0043).

import { expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE } from "@/parsers/sushi-station-formulas";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { upgradeTerms } from "./upgrade-terms";
import { applyPick, decideUpgrade, shopFromSave } from "./upgrades";

const BUDGET_MS = 50;

it("a shop decision on a full Board with the Wind and purple Fires owned takes under 50 ms", () => {
  const parsed = parseSushiStation(sampleSave)!;
  const upgradeLevels = [...parsed.upgradeLevels];
  for (const id of [
    SUSHI_UPGRADE.heatOfTheEastWind,
    SUSHI_UPGRADE.potassiumFirelighter,
  ]) {
    upgradeLevels[id] = 1;
  }
  const sushi = structuredClone(parsed.rawSushiData) as number[][];
  sushi[0] = sushi[0]!.map((t, i) => (sushi[1]![i]! >= 0 && t < 0 ? 33 : t));
  const station = {
    ...parsed,
    upgradeLevels,
    rawSushiData: sushi,
    cookRateBudget: null,
  };
  const start = shopFromSave(station);
  let shop = { ...start, bucks: 1e36 };
  // Once a visit, as the Cook Script builds them.
  const extraTerms = upgradeTerms(station);
  const took: number[] = [];
  for (let n = 0; n < 12; n++) {
    const from = performance.now();
    const d = decideUpgrade(shop, {
      extraTerms,
    });
    took.push(performance.now() - from);
    expect(d.kind).toBe("buy");
    if (d.kind === "buy") {
      shop = applyPick(shop, d.pick);
    }
  }
  // The median, so that the first runs' compile does not count.
  took.sort((a, b) => a - b);
  console.log(`a shop decision: ${took.map((t) => t.toFixed(0)).join(" ")} ms`);
  expect(took[6]!).toBeLessThan(BUDGET_MS);
});
