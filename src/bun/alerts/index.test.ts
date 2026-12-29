// The app's Dashboard alerts as wired (ADR 0120): each Sushi alert goes by when
// its own Script sent input.

import { afterAll, expect, mock, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DashboardAlertsState } from "../../shared/dashboard-alerts";
import type { SushiLookRequest } from "../../shared/sushi/look";
import type { SaveSnapshot } from "../save/save-holder";

const userData = mkdtempSync(join(tmpdir(), "alerts-index-"));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { saveHolder } = await import("../save/save-holder");
const hub = await import("../state-hub");
const research = await import("../scripts/world7/research/planning-thread");
const sushi = await import("../scripts/world7/sushi-station/planning-thread");
const { sushiSentAt } =
  await import("../scripts/world7/sushi-station/app-memory");
const { appAlerts } = await import("./index");

const BUILT = 1_000_000;
const SAVE: SaveSnapshot = {
  save: { data: {} } as never,
  lastUpdated: BUILT,
  receivedAt: BUILT,
  fromCache: false,
};
let state: DashboardAlertsState = { kind: "noSave" };
const asked: SushiLookRequest[] = [];
const NONE = { upgrade: 0, salt: 0, pepper: 0, saffron: 0 };
const spies = [
  spyOn(saveHolder, "latest").mockImplementation(() => SAVE),
  spyOn(saveHolder, "text").mockImplementation(() => "{}"),
  spyOn(saveHolder, "onSave").mockImplementation(() => {}),
  spyOn(saveHolder, "onLive").mockImplementation(() => {}),
  spyOn(saveHolder, "onCleared").mockImplementation(() => {}),
  spyOn(hub, "setState").mockImplementation(((_: string, to: unknown) => {
    state = to as DashboardAlertsState;
  }) as never),
  spyOn(research, "createLookThread").mockImplementation(() => ({
    answer: () => Promise.reject(new Error("not of this test")),
    dispose: () => {},
  })),
  spyOn(sushi, "createSushiLookThread").mockImplementation(() => ({
    answer: (request) => {
      asked.push(request);
      return Promise.resolve({
        upgrade: { reason: "a row" },
        spices: (["salt", "pepper", "saffron"] as const).map((kind) => ({
          kind,
          reason: kind,
          bucks: null,
        })),
      });
    },
    dispose: () => {},
  })),
];
afterAll(() => {
  for (const spy of spies) {
    spy.mockRestore();
  }
  Object.assign(sushiSentAt, NONE);
  rmSync(userData, { recursive: true, force: true });
});

const ids = async (scriptId: string): Promise<string[]> => {
  appAlerts.runEnded({ scriptId });
  await Bun.sleep(5);
  return state.kind === "ready" ? state.alerts.map(({ id }) => id) : [];
};

test("each Sushi alert waits for a Save newer than what its Script sent", async () => {
  const all = ["upgrade", "salt", "pepper", "saffron"] as const;
  appAlerts.start();
  await Bun.sleep(5);
  expect(await ids("world7.sushiStation.spice")).toEqual(
    all.map((of) => `sushi.${of}`)
  );
  for (const sent of all) {
    Object.assign(sushiSentAt, NONE, { [sent]: BUILT });
    expect(
      await ids(
        `world7.sushiStation.${sent === "upgrade" ? "upgrade" : "spice"}`
      )
    ).toEqual(all.filter((of) => of !== sent).map((of) => `sushi.${of}`));
  }
  Object.assign(sushiSentAt, NONE);
});

test("the look and the Runs get the settings of the page", async () => {
  appAlerts.sushiSettingsCame({ reserveHours: 4 });
  await Bun.sleep(5);
  expect(asked.at(-1)!.settings).toEqual({ reserveHours: 4 });
});
