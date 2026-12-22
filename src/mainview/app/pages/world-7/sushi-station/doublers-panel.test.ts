// The Advisor's doublers panel (#383): the counts from the Save, the ranking
// from the worker, on the Sample Save.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSushiStation } from "@/parsers/sushi-station";
import { rankDoublers } from "@/shared/sushi/doublers";
import type { SushiStationData } from "@/types/sushi-station";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { type DoublersState, DoublersPanel } from "./doublers-panel";

const sample = parseSushiStation(sampleSave)!;

const render = (
  doublersOwned: number,
  doubledUpgrades: number[] = [],
  state?: DoublersState
) => {
  const station: SushiStationData = {
    ...sample,
    doublersOwned,
    doubledUpgrades,
  };
  const html = renderToStaticMarkup(
    createElement(DoublersPanel, {
      station,
      state: state ?? { ranking: rankDoublers({ station }), pending: false },
      age: "3m ago",
    })
  );
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
  const places = [...html.matchAll(/data-doubler-place="(\w+)"/g)].map(
    (m) => m[1]
  );
  return { text, places };
};

describe("the doublers panel", () => {
  it("0 owned: says so, and where the first ones gain most", () => {
    const { text, places } = render(0);
    expect(text).toContain("0 doublers available (0 owned, 0 placed)");
    expect(text).toContain("this is where the first ones gain most");
    expect(places).toEqual(["1", "2", "3", "locked", "4", "5"]);
    expect(text).toContain("1 Wholesale Pricing Lv 315");
    expect(text).toMatch(/· No Tax on Tips Lv 0 .*needs Research 70/);
    expect(text).toContain("the same bucks buy 1.76x as much");
    expect(text).toContain("as of the Save, 3m ago");
  });

  it("names the rows not worth one, that a placement is permanent, and what Knowledge is counted from", () => {
    const { text } = render(0);
    expect(text).toContain(
      "Fuel Capacity I, II, III, IV, V (the shop buys the cap for seconds of bucks)"
    );
    expect(text).toContain("Quickpay Fee (the game never reads its quantity)");
    expect(text).toContain("A placement is permanent");
    expect(text).toContain("not yet seen working");
    expect(text).toContain("Knowledge is counted from Cooks alone");
  });

  it("1 available: counts it", () => {
    const { text, places } = render(1);
    expect(text).toContain("1 doubler available (1 owned, 0 placed)");
    expect(text).not.toContain("gain most");
    expect(places).toHaveLength(6);
  });

  it("all placed: marks the doubled Upgrades and ranks the next ones", () => {
    const { text, places } = render(2, [36, 41]);
    expect(text).toContain("0 doublers available (2 owned, 2 placed)");
    expect(text).toContain("this is where the next ones gain most");
    expect(text).toContain(
      "placed on: Wholesale Pricing (doubled), Hourly Wage Meter (doubled)"
    );
    expect(places[0]).toBe("1");
    expect(text).not.toContain("Wholesale Pricing Lv");
  });

  it("pending: the counts at once, the list still to come", () => {
    const { text, places } = render(1, [], { ranking: null, pending: true });
    expect(text).toContain("1 doubler available");
    expect(text).toContain("ranking…");
    expect(places).toEqual([]);
  });

  it("pending with a ranking before: shows it, marked as being redone", () => {
    const { text, places } = render(0, [], {
      ranking: rankDoublers({ station: sample }),
      pending: true,
    });
    expect(text).toContain("ranking again…");
    expect(places).toHaveLength(6);
  });

  it("failed: says so", () => {
    const { text } = render(1, [], { ranking: null, pending: false });
    expect(text).toContain("1 doubler available");
    expect(text).toContain("could not rank the Doublers");
  });
});
