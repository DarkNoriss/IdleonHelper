// A Run can say a line of text with "done" (`WorkEnd`). It is for the player to
// read: the Queue, the Due list and the Daily Auto do the same without it.
import { expect, jest, test } from "bun:test";
import { rmSync } from "node:fs";
import { KEPT_AUTOS_FILE } from "../queue/kept-autos";
import type { WorkEnd } from "../scripts/define-script";
import {
  advance,
  dataFile,
  file,
  HOUR,
  MINUTE,
  onDisk,
  startToday,
  useDataFolder,
} from "./testing/app";

useDataFolder();

/** One that reads like every other end. */
const TEXT = "failed, nothing was due, more today: 2 of 3 jobs not reached";

const START = 1_800_000_000_000;

/** A day's plan and a visit, on an app start of its own. */
const play = async (
  done: WorkEnd,
  hasRealList: boolean
): Promise<Record<string, unknown>> => {
  jest.setSystemTime(START);
  // More than there are Runs, so that every one of them ends so.
  const ends = () => Array.from({ length: 50 }, () => done);
  const app = await startToday({
    ends: { bake: ends(), sweep: ends(), paint: ends() },
    hasRealList,
    shorts: hasRealList ? [] : ["crumbs", "frame"],
    shortEnds: ends(),
  });
  app.daily.setOn(true);
  await advance(5000);
  const plan = app.steps();
  if (!hasRealList) {
    app.says.crumbs = "due";
    app.says.frame = "due";
    app.update();
    await advance(20 * MINUTE);
  }
  await advance(HOUR + 5000);
  const { day, visits } = onDisk();
  const played = {
    plan,
    ran: [...app.ran],
    states: structuredClone(app.states),
    day,
    visits,
    queue: app.engine.get().queue.map(({ scriptId, status, nextRunAt }) => ({
      scriptId,
      status,
      nextRunAt,
    })),
  };
  app.crash();
  rmSync(file(), { force: true });
  rmSync(dataFile(KEPT_AUTOS_FILE), { force: true });
  return played;
};

test.each([
  ["the app's own Due list", true],
  ["short entries", false],
])(
  "a text with done changes nothing that is played or kept, with %s",
  async (_, hasRealList) => {
    const without = await play({ kind: "done" }, hasRealList);
    expect(without.plan).toEqual({
      bake: "done",
      sweep: "done",
      paint: "done",
    });
    if (!hasRealList) {
      expect(without.ran).toContain("bake[crumbs]");
      expect(without.ran).toContain("paint[frame]");
    }
    expect(await play({ kind: "done", text: TEXT }, hasRealList)).toEqual(
      without
    );
  }
);
