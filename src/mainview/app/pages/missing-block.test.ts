// The dashboard's tile for what a resource holds back, rendered for a Save.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseConstructionSave } from "@/parsers/construction-save";
import { parseMissingSalts } from "@/parsers/missing-salts";
import type { RawJson } from "@/types/raw-json";
import sampleSave from "../../../../docs/game-data/sample-save.json";
import { MissingBlock, missingTiles } from "./missing-block";
import { glanceOf } from "./world-3/construction/glance";
import { leftToYou } from "./world-3/construction/jobs-words";

/** Made-up salts in the storage chest: the Sample Save leaves them out. */
const salts = (amounts: unknown[]) => ({
  ChestOrder: amounts.map((_, i) => `Refinery${i + 1}`),
  ChestQuantity: amounts,
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      [`InventoryOrder_${i}`, ["Blank"]],
      [`ItemQTY_${i}`, [0]],
    ]).flat()
  ),
});
const SHORT = salts([77, 10_088_508, 0, 21, 1_542_656, 441_079]);
const PLENTY = salts([1e9, 1e9, 1e9, 1e9, 1e9, 1e9]);

/** Every Building at level 1, with levels, Unpaid ones and progress made up. */
const tower = ({
  levels = {},
  unpaid = [],
  progress = {},
}: {
  levels?: Record<number, unknown>;
  unpaid?: number[];
  progress?: Record<number, number>;
}) => {
  const each = <T>(of: (i: number) => T) =>
    Array.from({ length: 27 }, (_, i) => of(i));
  return {
    Tower: [
      ...each((i) => levels[i] ?? 1),
      ...each((i) => (unpaid.includes(i) ? 2 : 1)),
      ...Array.from({ length: 12 }, () => -1),
      ...each((i) => progress[i] ?? 0),
    ],
  };
};

const save = (data: Record<string, unknown>) =>
  ({ data: { ...sampleSave.data, ...data } }) as unknown as RawJson;
const missing = (data: Record<string, unknown>) =>
  parseMissingSalts(save(data));

const html = (data: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(MissingBlock, { salts: missing(data), open: () => {} })
  );
const tile = (data: Record<string, unknown>) =>
  /<button.*<\/button>/
    .exec(html(data))?.[0]
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace("❯", "")
    .trim() ?? null;

describe("the tile for missing salts", () => {
  it("names each missing salt, how many are needed and how many are there", () => {
    expect(tile(SHORT)).toBe(
      "construction salts missing for Building levels: salt 1: 742 needed, 77 there; salt 3: 726 needed, 0 there; salt 4: 373 needed, 21 there"
    );
  });

  it("shows for an Unpaid level and for a Full Building's next one", () => {
    const none = salts([0, 0, 0, 0, 0, 0]);
    // Talent Book Library to level 2: 6 x 2 less 10%.
    const text =
      "construction salts missing for Building levels: salt 1: 10 needed, 0 there";
    expect(tile({ ...none, ...tower({ unpaid: [1] }) })).toBe(text);
    expect(tile({ ...none, ...tower({ progress: { 1: 236 } }) })).toBe(text);
    expect(tile({ ...none, ...tower({ progress: { 1: 235 } }) })).toBeNull();
  });

  it("is not there when the salts cover every level", () => {
    expect(html(PLENTY)).toBe("");
    expect(
      html({ ...salts([10, 0, 0, 0, 0, 0]), ...tower({ unpaid: [1] }) })
    ).toBe("");
  });

  it("claims nothing with salts or levels that the Save does not hold", () => {
    for (const data of [
      {},
      { ...SHORT, ChestQuantity: "" },
      { ...SHORT, ChestOrder: undefined },
      { ...SHORT, ...tower({}), Tower: "" },
      { ...SHORT, CogO: "" },
      { ...salts(["x", 0, 0, 0, 0, 0]), ...tower({ unpaid: [1] }) },
      { ...SHORT, ...tower({ unpaid: [1], levels: { 1: "x" } }) },
      // The Cost Cruncher sets every price.
      { ...SHORT, ...tower({ unpaid: [1], levels: { 5: "x" } }) },
    ]) {
      expect(html(data)).toBe("");
    }
    expect(
      renderToStaticMarkup(
        createElement(MissingBlock, { salts: null, open: () => {} })
      )
    ).toBe("");
  });

  it("says the same as the Construction page", () => {
    for (const data of [
      SHORT,
      salts([300, 0, 1e9, 0, 5, 0]),
      { ...SHORT, ...tower({ unpaid: [0, 5, 6, 15], progress: { 1: 236 } }) },
    ]) {
      const glance = glanceOf(parseConstructionSave(save(data))!);
      expect(missing(data)).toEqual(glance.jobs.leftToYou.missingSalts);
      const words = tile(data)!.split("levels: ")[1]!;
      expect(leftToYou(glance)[0]!.text).toStartWith(`${words}. `);
    }
  });

  it("opens the Construction page and starts nothing", () => {
    expect(missingTiles(missing(SHORT)).map(({ page }) => page)).toEqual([
      "world3/construction",
    ]);
  });
});
