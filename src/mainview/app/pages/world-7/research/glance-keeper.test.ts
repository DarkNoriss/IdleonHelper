// The Research page's glance from Save to Save, and whether its Save is one
// kept from before (#733).
import { expect, test } from "bun:test";
import type { ResearchGlance } from "./glance";
import { createGlanceKeeper, glanceStateFor } from "./glance-keeper";

const glance = (rollsLeft: number) =>
  ({ saved: null, rollsLeft }) as ResearchGlance;

/** A keeper whose reader answers when the test says so. */
const fake = () => {
  const asked: ((answer: ResearchGlance | null) => void)[] = [];
  const keeper = createGlanceKeeper(() => ({
    ask: () => new Promise((answer) => asked.push(answer)),
  }));
  return {
    keeper,
    asked,
    /** The page with this as its newest Save. */
    show: (rawJson: string, isKept: boolean) => {
      keeper.want(rawJson, isKept);
      return glanceStateFor(keeper.last(), rawJson, isKept);
    },
    land: async (rollsLeft: number, i = asked.length - 1) => {
      asked[i]!(glance(rollsLeft));
      await Bun.sleep(0);
    },
  };
};

test("a Save that turned out to be the server's is not a kept one while the next is read", async () => {
  const t = fake();
  t.show("a", true);
  await t.land(8);
  expect(t.show("a", true)).toMatchObject({ newer: false, isKept: true });
  expect(t.show("a", false)).toMatchObject({ newer: false, isKept: false });
  expect(t.show("b", false)).toMatchObject({ newer: true, isKept: false });
  expect(t.asked).toHaveLength(2);
});

test("a kept Save stays one while the server's is read, and its rolls with it", async () => {
  const t = fake();
  t.show("a", true);
  await t.land(8);
  expect(t.show("b", false)).toMatchObject({
    newer: true,
    isKept: true,
    glance: { rollsLeft: 8 },
  });
  await t.land(3);
  expect(t.show("b", false)).toMatchObject({
    newer: false,
    isKept: false,
    glance: { rollsLeft: 3 },
  });
});

test("the mark that changes while the Save is read counts, and it is read once", async () => {
  const t = fake();
  t.show("a", true);
  t.show("a", false);
  await t.land(8);
  expect(t.asked).toHaveLength(1);
  expect(t.show("b", false)).toMatchObject({ newer: true, isKept: false });
});

test("an older Save that is read late is not shown, nor one after a sign out", async () => {
  const t = fake();
  t.show("a", false);
  t.show("b", false);
  await t.land(1, 0);
  expect(t.show("b", false).kind).toBe("reading");
  await t.land(2, 1);
  expect(t.show("b", false)).toMatchObject({ glance: { rollsLeft: 2 } });
  expect(t.show("", false).kind).toBe("no-save");
  expect(t.show("c", false).kind).toBe("reading");
});
