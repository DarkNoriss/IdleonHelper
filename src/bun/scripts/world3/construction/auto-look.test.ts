import { describe, expect, test } from "bun:test";
import { cogSlotPrice } from "../../../../shared/construction/cog-slots";
import { ALL_JOBS } from "../../../../shared/construction/due";
import { constructionCogs, EMPTY } from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import { afterJob, lookJob, type LookRequest, orderJob } from "./auto-look";

const save = sampleConstruction();
const { layout } = constructionCogs(save);
const REQUEST: LookRequest = {
  ask: "look",
  save,
  layout,
  receivedAt: 0,
  trimmedSlots: 1,
  untouched: null,
  goal: "auto",
  switches: ALL_JOBS,
  now: 0,
  steps: 400,
};
const planOf = (edit: Partial<LookRequest> = {}) => {
  const { plan } = lookJob({ ...REQUEST, ...edit });
  if (plan === null || "failed" in plan) {
    throw new Error("no plan");
  }
  return plan;
};

describe("a look", () => {
  test("plans, and trashes no Cog the plan uses", () => {
    const { layout: planned, trashable, used } = planOf();
    expect(planned).toHaveLength(layout.length);
    expect(trashable.length).toBeGreaterThan(0);
    for (const place of trashable) {
      expect(used).not.toContain(layout[place]!);
    }
  });

  test("says what the weights of Auto were chosen by", () => {
    const { measured, weights } = planOf();
    expect(measured!.next!.days).toBeGreaterThan(365);
    expect(weights.flaggyRate).toBe(0.05);
    expect(planOf({ goal: "flags" }).measured).toBeNull();
  });

  test("without knowing where the Cogs lie it plans nothing", () => {
    const look = lookJob({ ...REQUEST, layout: null });
    expect(look).toMatchObject({ plan: null, rates: null });
    expect(look.due.buildings.levelling.length).toBeGreaterThan(0);
  });

  test("counts on the Cog slots whose Flag is full by now", () => {
    const flag = save.sideColumns.find(({ slot }) =>
      save.flags.includes(slot)
    )!.slot;
    const nearly = {
      ...save,
      sideColumns: save.sideColumns.map((one) =>
        one.slot === flag
          ? { ...one, filled: 0.999999 * cogSlotPrice(flag) }
          : one
      ),
    };
    const later = { save: nearly, now: 1000 * 3_600_000 };
    expect(planOf({ ...later, now: 0 }).opens).toEqual([]);
    expect(planOf(later).opens).toContain(flag);
    // They are the player's: nobody opens it.
    expect(
      planOf({ ...later, switches: { ...ALL_JOBS, flags: false } }).opens
    ).toEqual([]);
  });

  test("the free Spare places are those of now, not of the Save", () => {
    const [one] = planOf().trashable;
    const less = layout.map((id, place) => (place === one ? EMPTY : id));
    const free = (at: readonly number[]) =>
      afterJob({ ...REQUEST, ask: "after", layout: at }).due.collect.free
        .atLeast;
    expect(free(less)).toBe(free(layout) + 1);
  });
});

describe("what fills by itself", () => {
  test("a Trimmed slot builds faster, and an unknown one is not guessed", () => {
    const rates = (trimmedSlots: number | null) =>
      afterJob({
        ...REQUEST,
        ask: "after",
        trimmedSlots,
      }).fills!.buildings.map(({ perHour }) => perHour);
    const [first, , , fourth] = rates(3);
    expect(first!).toBeGreaterThan(fourth!);
    expect(rates(4)[3]).toBe(first!);
    // The Sample Save proves at least 3.
    expect(rates(1)).toEqual([first!, first!, first!, fourth!]);
    expect(rates(null)).toEqual([first!, first!, first!, null]);
  });

  test("a look says the same of it as the job after a Construction Cycle", () => {
    const request = { ...REQUEST, goal: "exp", trimmedSlots: 4 } as const;
    expect(lookJob(request).fills).toEqual(
      afterJob({ ...request, ask: "after" }).fills
    );
  });

  test("each Flag by the boosts on its Cog slot; nothing without a layout", () => {
    const { flags } = afterJob({ ...REQUEST, ask: "after" }).fills!;
    expect(flags.map(({ slot }) => slot).sort((a, b) => a - b)).toEqual([
      115, 116, 117, 118,
    ]);
    expect(flags.every(({ perHour }) => perHour! > 0)).toBe(true);
    expect(lookJob({ ...REQUEST, layout: null }).fills).toBeNull();
  });
});

test("the drags to a plan leave out a Cog that is gone since", () => {
  const { layout: target, drags } = planOf();
  expect(orderJob({ ask: "order", save, layout, target }).drags).toEqual(drags);
  const [gone] = planOf().trashable;
  const less = layout.map((id, place) => (place === gone ? EMPTY : id));
  expect(() =>
    orderJob({ ask: "order", save, layout: less, target })
  ).not.toThrow();
});
