import { describe, expect, it } from "bun:test";
import { countDrags } from "./cog-moves";
import { EMPTY } from "./rules";

describe("the drags from one layout to another", () => {
  it.each([
    ["nothing changed", [0, 1, 2], [0, 1, 2], 0],
    ["two Cogs change places", [0, 1, 2], [1, 0, 2], 1],
    ["a ring of three", [0, 1, 2], [1, 2, 0], 2],
    ["two rings", [0, 1, 2, 3], [1, 0, 3, 2], 2],
    ["one to an empty place", [0, EMPTY], [EMPTY, 0], 1],
    // The Cog on the character's place goes to a Spare place first
    ["a character from a maker", [0, 1, EMPTY], [1, EMPTY, 0], 2],
  ])("%s", (_, from, to, drags) => {
    expect(countDrags(from, to)).toBe(drags);
  });
});
