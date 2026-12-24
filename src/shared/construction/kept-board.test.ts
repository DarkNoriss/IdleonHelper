import { describe, expect, it } from "bun:test";
import { orderDrags } from "./cog-drags";
import { keepBoard, layoutOfKept, liesAs } from "./kept-board";
import { constructionCogs, SPARE_FROM } from "./rules";
import { sampleConstruction } from "./testing/sample";

const save = sampleConstruction();
const account = constructionCogs(save);
const swapped = (a: number, b: number): number[] => {
  const layout = Array.from(account.layout);
  [layout[a], layout[b]] = [layout[b]!, layout[a]!];
  return layout;
};

describe("a board written down", () => {
  it("holds no character's name", () => {
    const text = JSON.stringify(keepBoard(save, account.layout));
    expect(text).not.toMatch(/Hero/);
    expect(new Set(text.match(/player \w+/g)).size).toBe(11);
  });

  it("is laid again by the drags that undo what was done", () => {
    const kept = keepBoard(save, account.layout);
    const now = swapped(3, 120);
    const { layout, missing } = layoutOfKept(save, now, kept);
    expect(missing).toBe(0);
    const { drags } = orderDrags(save, account, now, layout);
    expect(drags).toHaveLength(1);
    expect(new Set([drags[0]!.from, drags[0]!.to])).toEqual(new Set([3, 120]));
  });

  it("needs no drag where it lies already", () => {
    const kept = keepBoard(save, account.layout);
    const { layout } = layoutOfKept(save, account.layout, kept);
    expect(orderDrags(save, account, account.layout, layout).drags).toEqual([]);
  });

  it("says how many of its Cogs are gone", () => {
    const { cogs } = keepBoard(save, account.layout);
    const kept = { cogs: [...cogs, { ...cogs[0]!, name: "Cog9" }] };
    expect(layoutOfKept(save, account.layout, kept).missing).toBe(1);
  });
});

describe("whether a later Save shows a layout", () => {
  it("goes by the Cogs that count, not by the Spare places", () => {
    expect(liesAs(save, account.layout, save)).toBe(true);
    expect(liesAs(save, swapped(1, 2), save)).toBe(false);
    expect(liesAs(save, swapped(SPARE_FROM, SPARE_FROM + 5), save)).toBe(true);
  });
});
