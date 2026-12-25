// Every entry of the Due list has all its parts (#674, user story 48 of #669).
import { describe, expect, mock, test } from "bun:test";
import { PAGE_IDS } from "../../mainview/app/page-ids";
import { AUTOS_WITH_SETTINGS } from "../../shared/auto-settings";
import type { WorkEnd } from "../scripts/define-script";
import { DUE_TABLE } from "./table";
import { listRequest } from "./testing/facts";
import { workOutDueList } from "./work-out";

mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { allScripts } = await import("../scripts/index");
const { RUN_JOBS } = await import("../scripts/world3/construction/auto");

/** The jobs a Run of each Script can be asked for alone. */
const JOBS_OF: Record<string, readonly string[]> = {
  "world3.construction.construction": Object.keys(RUN_JOBS),
};

const ENDS: WorkEnd[] = [
  { kind: "done" },
  { kind: "nothingDue", why: "all is quiet" },
  { kind: "failed", why: "the shop did not open", mayTryAgain: true },
  { kind: "moreToday", why: "the time was up" },
];

test("the order of the day", () => {
  expect(DUE_TABLE.map(({ id, kind }) => [id, kind])).toEqual([
    ["buildings", "short"],
    ["flags", "short"],
    ["jewelCogs", "short"],
    ["construction", "step"],
    ["sushi", "step"],
    ["research", "step"],
    ["minehead", "step"],
  ]);
});

test("no two entries have one id", () => {
  expect(new Set(DUE_TABLE.map(({ id }) => id)).size).toBe(DUE_TABLE.length);
});

describe.each(DUE_TABLE.map((row) => [row.id, row] as const))(
  "the entry %s",
  (_, row) => {
    test("names a Script that has an Auto, and the jobs of a Run for it", () => {
      const script = allScripts.find(({ id }) => id === row.script.id);
      expect(script?.isAuto?.(["auto"])).toBe(true);
      const { jobs } = row.script;
      if (jobs !== "all") {
        expect(jobs.length).toBeGreaterThan(0);
        expect(JOBS_OF[row.script.id]).toEqual(
          expect.arrayContaining([...jobs])
        );
      }
      // A short one is a part of what its Script does.
      expect(jobs === "all").toBe(row.kind === "step");
    });

    test("names a Script whose settings the window tells, or no step could start it", () => {
      const told: readonly string[] = AUTOS_WITH_SETTINGS;
      expect(told).toContain(row.script.id);
    });

    test("has a due rule that tells of each part why, by a Save", () => {
      const [told] = workOutDueList(listRequest(), [row]);
      expect(told!.error).toBeNull();
      expect(told!.told!.parts.length).toBeGreaterThan(0);
      for (const { label, does, why } of told!.told!.parts) {
        expect(label).not.toBe("");
        expect(does.length).toBeGreaterThan(0);
        expect(why).not.toBe("");
      }
    });

    test("says what it may spend, and has a page and a name", () => {
      expect(row.spends.trim()).not.toBe("");
      expect(row.name.trim()).not.toBe("");
      expect(PAGE_IDS).toContain(row.page);
    });

    test("is off until its live check has passed (ADR 0092)", () => {
      expect(row.startsOn).toBe(false);
    });

    test("has a summary line for each way a Run ends", () => {
      const lines = ENDS.map(row.summary);
      expect(new Set(lines).size).toBe(ENDS.length);
      for (const [i, end] of ENDS.entries()) {
        expect(lines[i]).toContain(row.name);
        if (end.kind !== "done") {
          expect(lines[i]).toContain(end.why);
        }
      }
    });

    test("names a Daily step that is there, when it belongs to one", () => {
      if (row.kind === "short" && row.step !== null) {
        const step = DUE_TABLE.find(({ id }) => id === row.step);
        expect(step?.kind).toBe("step");
        expect(step?.script.id).toBe(row.script.id);
      }
    });
  }
);
