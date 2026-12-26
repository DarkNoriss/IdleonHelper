// "stop at home" while the Daily Auto asks for the Sushi Station's step (#753,
// ADR 0117): the real last Run, in the app of the Daily Auto's tests.

import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { endWithLastRun } from "../queue/last-run";
import { defineScript, isAutoMode } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import {
  advance,
  HOUR,
  IDS,
  onDisk,
  startToday,
  useDataFolder,
} from "./testing/app";

const userData = mkdtempSync(join(tmpdir(), "stop-at-home-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { default: sushi } =
  await import("../scripts/world7/sushi-station/sushi-script");

useDataFolder();

/** Each Auto works for a second; a last Run is the Sushi Station's own. */
const start = async () => {
  const app = await startToday();
  const ran: string[] = [];
  app.engine.registerScripts(
    IDS.map((id) =>
      defineScript<unknown[], unknown>({
        id: `script.${id}`,
        name: id,
        isAuto: isAutoMode,
        startsOver: () => true,
        run: async (run) => {
          ran.push(`${id} ${String(run.args[0])}`);
          if (run.args[0] === "last") {
            return sushi.run(run);
          }
          await delay(1000, run.token);
          return { nextRunAt: Date.now() + HOUR, work: { kind: "done" } };
        },
      })
    )
  );
  return { app, ran };
};

test("a step that was asked for and did not start is skipped, as after a ×, and can be asked for again", async () => {
  const { app, ran } = await start();
  app.engine.pause();
  app.daily.setOn(true);
  await advance(100);
  expect(app.step("bake").state).toBe("asked");

  endWithLastRun(app.engine, app.itemOf("bake"), ["last"]);
  await advance(100);
  expect(app.step("bake").state).toBe("skipped");
  app.engine.resume();
  await advance(5000);
  expect(ran).toEqual(["bake last", "sweep auto", "paint auto"]);
  expect(app.step("bake").state).toBe("skipped");
  expect(app.state().plan).toBe("over");

  app.enqueue("bake");
  app.daily.runNow();
  await advance(5000);
  expect(app.step("bake").state).toBe("done");
});

test("a step whose Cycle froze after the press can be asked for again", async () => {
  const { app, ran } = await start();
  app.daily.setOn(true);
  await advance(500);
  expect(app.step("bake").state).toBe("playing");

  endWithLastRun(app.engine, app.itemOf("bake"), ["last"]);
  // The last Run starts over in the place of the Cycle, with what it was
  // asked for.
  void app.engine.cutOff({ frozeAt: Date.now() });
  await advance(5000);
  expect(ran.slice(0, 2)).toEqual(["bake auto", "bake last"]);
  expect(onDisk().day!.steps.bake).toMatchObject({
    state: "failed",
    why: expect.stringContaining("stopped at home"),
    mayTryAgain: true,
  });
});
