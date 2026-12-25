import { describe, expect, it } from "bun:test";
import {
  averageLevels,
  type BubbleOrderInput,
  bubbleOrder,
  DEFAULT_BUBBLE_GOALS,
  flatLevels,
  hasHighestValue,
} from "./bubble-order";
import { BUBBLES } from "./bubbles";
import { levelsOf, placeOf } from "./testing/bubble-levels";

const orderOf = (
  found: Record<string, number | null>,
  more: Partial<BubbleOrderInput> = {}
) =>
  bubbleOrder({
    levels: levelsOf(found),
    levelsGiven: 1,
    goals: [],
    skipped: new Set(),
    ...more,
  });
const names = (...input: Parameters<typeof orderOf>) =>
  orderOf(...input).order.map(({ bubble }) => bubble.name);
const whyLeftOut = (
  place: string | number,
  ...input: Parameters<typeof orderOf>
) => {
  const flatIndex = typeof place === "string" ? placeOf(place) : place;
  return orderOf(...input).leftOut.find((one) => one.flatIndex === flatIndex)
    ?.why;
};
const goal = (name: string, level: number) => ({
  flatIndex: placeOf(name),
  level,
});

describe("the order by growth", () => {
  it("puts the largest share gained by one upgrade first", () => {
    // Both near their highest value alike, so the lower level gains more.
    expect(names({ "Dream Of Ironfish": 60, "Penny Of Strength": 30 })).toEqual(
      ["Penny Of Strength", "Dream Of Ironfish"]
    );
    // From 40 of 80 at level 40 to 80 x 41 / 81.
    const [first] = orderOf({ Shimmeron: 40 }).order;
    expect(first?.why.kind === "growth" && first.why.growth).toBeCloseTo(
      Math.log(82 / 81),
      9
    );
  });

  it("counts all the levels one upgrade gives", () => {
    // One level: 276/264 against 12006/11506. Five: 368/308 against
    // 14094/11594.
    const found = { "Orange Bargain": 11, "Bone Bubble": 22 };
    expect(names(found)[0]).toBe("Orange Bargain");
    expect(names(found, { levelsGiven: 5 })[0]).toBe("Bone Bubble");
  });

  it("knows how many levels an upgrade gives on average", () => {
    expect(averageLevels(0, "particle")).toBe(1);
    // 1, or 2 with 49 in 100
    expect(averageLevels(50, "particle")).toBeCloseTo(1.49, 9);
  });
});

describe("the Bubble goals", () => {
  it("come first, as the player sorted them, until they are reached", () => {
    const found = { "Hearty Diggy": 10, Carpenter: 400, Shimmeron: 300 };
    const goals = [goal("Shimmeron", 301), goal("Carpenter", 500)];
    expect(names(found, { goals })).toEqual([
      "Shimmeron",
      "Carpenter",
      "Hearty Diggy",
    ]);
    expect(names({ ...found, Shimmeron: 301 }, { goals })).toEqual([
      "Carpenter",
      "Hearty Diggy",
      "Shimmeron",
    ]);
  });

  it("start with Laaarrrryyyy to level 500", () => {
    expect(DEFAULT_BUBBLE_GOALS).toEqual([goal("Laaarrrryyyy", 500)]);
  });

  it("are the only way for a Bubble without a highest value", () => {
    const found = { "Call Me Bob": 400, Shimmeron: 300 };
    expect(names(found)).toEqual(["Shimmeron"]);
    expect(whyLeftOut("Call Me Bob", found)).toBe("noHighestValue");
    const goals = [goal("Call Me Bob", 401)];
    expect(names(found, { goals })[0]).toBe("Call Me Bob");
    expect(names({ ...found, "Call Me Bob": 401 }, { goals })).toEqual([
      "Shimmeron",
    ]);
  });
});

describe("the Bubbles left out", () => {
  it("are 22 for want of a highest value", () => {
    expect(BUBBLES.filter((bubble) => !hasHighestValue(bubble))).toHaveLength(
      22
    );
  });

  it("are the skipped ones and those not found, goal or not", () => {
    const goals = [goal("Shimmeron", 500), goal("Carpenter", 500)];
    const found = { Shimmeron: 300 };
    const skipped = new Set([placeOf("Shimmeron")]);
    expect(names(found, { goals, skipped })).toEqual([]);
    expect(whyLeftOut("Shimmeron", found, { goals, skipped })).toBe("skipped");
    expect(whyLeftOut("Carpenter", found, { goals })).toBe("notFound");
  });

  it("are the places the game keeps free, and a Bubble the app does not know", () => {
    expect(whyLeftOut(34, {})).toBe("placeholder");
    const levels = levelsOf({});
    levels[34] = 7;
    expect(whyLeftOut(34, {}, { levels })).toBe("unknownBubble");
  });

  it("are those whose level cannot be read", () => {
    expect(whyLeftOut("Shimmeron", { Shimmeron: null })).toBe("unknownLevel");
  });
});

describe("the levels by place", () => {
  it("are those of the four cauldrons in a row, unknown where they lack", () => {
    const levels = flatLevels([[1, 2], [3], [], [4]]);
    expect(levels).toHaveLength(140);
    expect([levels[0], levels[1], levels[2], levels[35], levels[105]]).toEqual([
      1,
      2,
      null,
      3,
      4,
    ]);
  });
});
