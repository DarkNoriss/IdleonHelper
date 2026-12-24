import { describe, expect, it } from "bun:test";
import { countDrags } from "./cog-moves";
import { EMPTY } from "./rules";

describe("the drags from one layout to another", () => {
  it.each([
    ["nothing changed", [1, 2, 3], [1, 2, 3], 0],
    ["two Cogs change places", [1, 2, 3], [2, 1, 3], 1],
    ["a ring of three", [1, 2, 3], [2, 3, 1], 2],
    ["two rings", [1, 2, 3, 4], [2, 1, 4, 3], 2],
    ["one to an empty place", [1, EMPTY], [EMPTY, 1], 1],
    // The Cog on the character's place goes to a Spare place first
    ["a character from a maker", [1, 2, EMPTY], [2, EMPTY, 1], 2],
  ])("%s", (_, from, to, drags) => {
    expect(countDrags(from, to)).toBe(drags);
  });
});
