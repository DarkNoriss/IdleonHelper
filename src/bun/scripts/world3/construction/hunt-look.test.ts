import { expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { ALL_JOBS } from "../../../../shared/construction/due";
import {
  constructionCogs,
  SIDE_FROM,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import { lookJob } from "./auto-look";
import { huntLookJob, type HuntLookRequest } from "./hunt-look";

/** Every free Spare place holds a weak Small cog: more than stay of a kind. */
const names = JSON.parse(sampleSave.data.CogO as string) as string[];
const save = sampleConstruction({
  CogO: JSON.stringify(
    names.map((name, place) =>
      name === "Blank" && place >= SPARE_FROM && place < SIDE_FROM
        ? "CogSma1"
        : name
    )
  ),
});
const { cogs, layout } = constructionCogs(save);
const REQUEST: HuntLookRequest = {
  ask: "hunt",
  save,
  layout,
  receivedAt: 0,
  trimmedSlots: 1,
  untouched: null,
  goal: "build",
  switches: ALL_JOBS,
  steps: 400,
};

test("a list for each Cog board goal, the player's first, without Small cogs", () => {
  const { plan } = lookJob({ ...REQUEST, ask: "look", now: null });
  const { lists } = huntLookJob(REQUEST);
  if (plan === null || "failed" in plan) {
    throw new Error("no plan");
  }
  expect(lists.map(({ goal }) => goal)).toEqual([
    "build",
    "auto",
    "flags",
    "exp",
  ]);
  const isSmall = (place: number) => cogs[layout[place]!]!.small !== null;
  expect(plan.trashable.some(isSmall)).toBe(true);
  expect(lists[0]!.places).toEqual(
    plan.trashable.filter((place) => !isSmall(place))
  );
  expect(lists[0]!.places.length).toBeGreaterThan(0);
  for (const place of lists.flatMap(({ places }) => places)) {
    expect(place).toBeGreaterThanOrEqual(SPARE_FROM);
    expect(place).toBeLessThan(SIDE_FROM);
    const cog = cogs[layout[place]!]!;
    expect(cog.small).toBeNull();
    expect(["nooby", "decent", "superb", "ulti", "jewel"]).toContain(cog.kind);
  }
});

test("without a layout there is no list", () => {
  expect(huntLookJob({ ...REQUEST, layout: null })).toMatchObject({
    plan: null,
    lists: [],
  });
});
