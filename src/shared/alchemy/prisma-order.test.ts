import { describe, expect, it } from "bun:test";
import {
  DEFAULT_PRISMA_ORDER,
  PRISMATIC_ORDER,
  planPrismaBubbles,
} from "./prisma-order";
import { placeOf } from "./testing/bubble-levels";

const ORDER = ["Shimmeron", "Carpenter", "Multorange"].map(placeOf);

/** Levels of Power alone; every Bubble of it is found but those named. */
const plan = (
  fragments: number | null,
  {
    levels = {},
    prismatic = [],
    order = ORDER,
  }: {
    levels?: Record<string, number | null>;
    prismatic?: string[] | null;
    order?: number[];
  } = {}
) => {
  const power: (number | null)[] = Array.from({ length: 35 }, () => 5);
  for (const [name, level] of Object.entries(levels)) {
    power[placeOf(name)] = level;
  }
  const answer = planPrismaBubbles(
    {
      bubbleLevels: [power, [], [], []],
      prismaFragments: fragments,
      prismaticBubbleFlatIndices: prismatic && new Set(prismatic.map(placeOf)),
    },
    order
  );
  return (
    answer && {
      make: answer.make.map(({ name }) => name),
      next: answer.next?.name ?? null,
      passedOver: answer.passedOver.map(({ bubble, why }) => [
        bubble.name,
        why,
      ]),
      unread: answer.unread?.name ?? null,
    }
  );
};

describe("the next Prisma bubbles", () => {
  it("are the first of the list, as many as the fragments pay for at 10", () => {
    expect(plan(9)).toMatchObject({ make: [], next: "Shimmeron" });
    expect(plan(29.9)).toMatchObject({
      make: ["Shimmeron", "Carpenter"],
      next: "Multorange",
    });
    expect(plan(20, { prismatic: ["Shimmeron"] })).toMatchObject({
      make: ["Carpenter", "Multorange"],
      next: null,
    });
  });

  it("pass over one not found yet, and name it", () => {
    expect(plan(10, { levels: { Shimmeron: 0 } })).toMatchObject({
      make: ["Carpenter"],
      passedOver: [["Shimmeron", "notFound"]],
    });
  });

  it("are never active, and never off the list", () => {
    expect(
      plan(1000, { order: ["Call Me Bob", "Carpenter"].map(placeOf) })
    ).toEqual({
      make: ["Carpenter"],
      next: null,
      passedOver: [["Call Me Bob", "active"]],
      unread: null,
    });
  });

  it("are made once, though the list names one twice", () => {
    expect(plan(1000, { order: [...ORDER, ...ORDER] })?.make).toHaveLength(3);
  });

  it("stop at what cannot be read: it cannot be undone", () => {
    expect(plan(null)).toBeNull();
    expect(plan(100, { prismatic: null })).toBeNull();
    expect(plan(100, { levels: { Carpenter: null } })).toMatchObject({
      make: ["Shimmeron"],
      next: null,
      unread: "Carpenter",
    });
  });
});

describe("the list every account starts from", () => {
  it("has each of its names once in the game, none active", () => {
    expect(DEFAULT_PRISMA_ORDER).toHaveLength(PRISMATIC_ORDER.length);
    expect(DEFAULT_PRISMA_ORDER).toHaveLength(25);
    expect(DEFAULT_PRISMA_ORDER[0]).toBe(placeOf("Laaarrrryyyy"));
  });
});
