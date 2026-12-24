import { describe, expect, test } from "bun:test";
import { orderDrags } from "../../../../shared/construction/cog-drags";
import {
  constructionCogs,
  EMPTY,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import { createCogMemory, type PendingDrag } from "./cog-memory";

const save = sampleConstruction();
const { layout } = constructionCogs(save);
/** Free in the Sample Save. */
const FREE = layout.findIndex((id, place) => place >= 108 && id === EMPTY);
const AT = 1_000_000;

const drag = (from: number, to: number): PendingDrag => ({
  drag: {
    from,
    to,
    cog: from,
    other: to,
    shelfOpen: false,
    page: null,
  },
  before: [
    { picture: [], number: [] },
    { picture: [], number: [] },
  ],
  expected: {
    numbers: [false, false],
    redrawn: false,
    isSmall: false,
    flags: [],
  },
});

test("nothing done: the Save is what is known", () => {
  expect(createCogMemory().now(save, 0)).toEqual({ save, layout });
});

describe("a drag", () => {
  test("is known until a Save built more than 10 s later", () => {
    const memory = createCogMemory();
    memory.sends({ save, layout }, drag(3, 4), AT);
    memory.saw(true, AT);
    const moved = layout.with(3, 4).with(4, 3);
    expect(memory.now(save, AT + 10_000)!.layout).toEqual(moved);
    expect(memory.now(save, AT + 10_001)!.layout).toEqual(layout);
    // From then on that Save counts.
    expect(memory.now(save, 0)!.layout).toEqual(layout);
  });

  test("that did not land leaves the Cogs as they were", () => {
    const memory = createCogMemory();
    memory.sends({ save, layout }, drag(3, 4), AT);
    memory.saw(false, AT);
    expect(memory.now(save, 0)!.layout).toEqual(layout);
  });

  test("whose end is not known leaves only a later Save", () => {
    const memory = createCogMemory();
    memory.sends({ save, layout }, drag(3, 4), AT);
    expect(memory.pending()).toMatchObject({ drag: { from: 3, to: 4 } });
    memory.saw(null, AT);
    expect(memory.now(save, 0)).toBeNull();
    expect(memory.shownFrom()).toBe(AT + 10_000);
    expect(memory.now(save, AT + 11_000)).not.toBeNull();
  });
});

describe("a collected Cog", () => {
  test("lies on its place, and is unknown until a later Save", () => {
    const memory = createCogMemory();
    memory.collected(save, FREE - 108, AT);
    const known = memory.now(save, 0)!;
    expect(known.layout[FREE]).toBe(FREE);
    expect(known.save.sparePlaces[FREE - 108]!.cog).toBeNull();
    const { cogs } = constructionCogs(known.save);
    expect(cogs[FREE]!.known).toBe(false);
    expect(memory.now(save, AT + 11_000)).toEqual({ save, layout });
  });

  test("may lie on a place that a drag has freed", () => {
    const memory = createCogMemory();
    memory.sends({ save, layout }, drag(110, FREE), AT);
    memory.saw(true, AT);
    memory.collected(save, 110 - 108, AT);
    const { layout: now, save: known } = memory.now(save, 0)!;
    expect(now[FREE]).toBe(110);
    // Its id is one that no other Cog has.
    expect(now.filter((id) => id === now[110])).toHaveLength(1);
    const account = constructionCogs(known);
    expect(account.cogs[now[110]!]!.known).toBe(false);
    expect(() => orderDrags(known, account, now, now)).not.toThrow();
  });

  test("after a drag nobody looked at: only a later Save tells", () => {
    const memory = createCogMemory();
    memory.sends({ save, layout }, drag(3, 4), AT);
    memory.collected(save, FREE - 108, AT);
    expect(memory.now(save, 0)).toBeNull();
  });
});

test("after a Game restart only a Save of the restarted game tells", () => {
  const memory = createCogMemory();
  memory.collected(save, FREE - 108, AT);
  memory.forgetGame(AT + 5000);
  expect(memory.now(save, AT + 12_000)).toBeNull();
  expect(memory.now(save, AT + 15_001)).toEqual({ save, layout });
});

test("a new Cog on the place of a trashed one is there, and is unknown", () => {
  const save = sampleConstruction();
  const layout = [...constructionCogs(save).layout];
  const place = save.sparePlaces.find(({ cog }) => cog !== "empty")!.place;
  const memory = createCogMemory();
  // Every place that is free in the Save has a new Cog, by now.
  const known = {
    save: structuredClone(save),
    layout: layout.map((id, at) => (id === EMPTY ? at : id)).with(place, EMPTY),
  };
  memory.knows(known, 1);
  memory.collected(save, place - SPARE_FROM, 2);
  const after = memory.since(known)!;
  const id = after.layout[place]!;
  expect(id).toBe(place);
  expect(after.save.sparePlaces[place - SPARE_FROM]!.cog).toBeNull();
});
