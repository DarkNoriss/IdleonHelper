import { expect, test } from "bun:test";
import { VIALS } from "../../../../shared/alchemy/vials";
import { shelfOffset, vialPoint, wayToVial } from "./vial-places";

test("the bar moves the shelf from its start to its end and no further", () => {
  expect(shelfOffset(0)).toBe(0);
  expect(shelfOffset(6)).toBe(0);
  expect(shelfOffset(400)).toBeLessThan(-1500);
  expect(shelfOffset(770)).toBe(shelfOffset(900));
});

test("the way to each Vial brings it into view, nearest to the click", () => {
  for (const { vial } of VIALS) {
    const way = wayToVial(vial);
    expect(way.bar.x).toBeGreaterThanOrEqual(6);
    expect(way.bar.x).toBeLessThan(770);
    // In the part of the screen where a click counts for the shelf.
    expect(way.vial.x).toBeGreaterThan(50);
    expect(way.vial.x).toBeLessThan(740);
    expect(way.vial.y).toBeGreaterThan(66 + 32);
    expect(way.vial.y).toBeLessThan(420 + 32);
    const offset = shelfOffset(way.bar.x);
    for (const { vial: other } of VIALS) {
      if (other !== vial) {
        expect(vialPoint(other, offset)).not.toEqual(way.vial);
      }
    }
  }
});
