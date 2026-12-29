// The Sushi Station's alerts through the look at each Save (ADR 0120): what they
// go by, and that one waits for a Save that shows its Run.
import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { SushiSettings } from "@/types/scripts";
import type { DashboardAlertsState } from "../../shared/dashboard-alerts";
import type { SushiSentAt } from "../../shared/sushi/alerts";
import type { SushiLook, SushiLookRequest } from "../../shared/sushi/look";
import { createSaveHolder } from "../save/save-holder";
import { createAlerts } from "./alerts";
import { sushiSource } from "./sushi-source";

const START = 1_800_000_000_000;
const MINUTE = 60_000;
const SPICE = "world7.sushiStation.spice";
const ALL: SushiLook = {
  upgrade: { reason: "a row" },
  spices: [{ kind: "salt", reason: "Salt (3 left)", bucks: null }],
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(START);
});
afterEach(() => {
  jest.useRealTimers();
});

const setUp = () => {
  const saves = createSaveHolder();
  const states: DashboardAlertsState[] = [];
  const asked: SushiLookRequest[] = [];
  const sent: { -readonly [K in keyof SushiSentAt]: number } = {
    upgrade: 0,
    salt: 0,
    pepper: 0,
    saffron: 0,
  };
  let settings: SushiSettings = {};
  let n = 0;
  const alerts = createAlerts({
    saves,
    source: sushiSource({
      openThread: () => ({
        answer: (request) => {
          asked.push(request);
          return Promise.resolve(ALL);
        },
        dispose: () => {},
      }),
      settings: () => settings,
      sentAt: () => sent,
    }),
    publish: (state) => states.push(state),
    log: () => {},
  });
  const settle = async () => {
    for (let i = 0; i < 20; i++) {
      await Promise.resolve();
    }
  };
  alerts.start();
  return {
    alerts,
    asked,
    sent,
    settle,
    set: (given: SushiSettings) => {
      settings = given;
    },
    save: async () => {
      jest.setSystemTime(Date.now() + MINUTE);
      saves.put(JSON.stringify({ data: { n: ++n }, lastUpdated: Date.now() }), {
        fromCache: false,
      });
      await settle();
    },
    alertsNow: () => {
      const state = states.at(-1)!;
      return state.kind === "ready" ? state.alerts : [];
    },
  };
};

test("a spice's alert goes at the end of its Run and waits for a newer Save", async () => {
  const t = setUp();
  await t.save();
  expect(t.alertsNow().map(({ id }) => id)).toEqual([
    "sushi.upgrade",
    "sushi.salt",
  ]);
  t.sent.salt = Date.now() + 1;
  t.alerts.runEnded({ scriptId: SPICE });
  await t.settle();
  expect(t.alertsNow().map(({ id }) => id)).toEqual(["sushi.upgrade"]);
  await t.save();
  expect(t.alertsNow()).toHaveLength(2);
});

test("the player's settings are looked at anew and go to the Upgrade Run", async () => {
  const t = setUp();
  await t.save();
  expect(t.asked.at(-1)!.settings).toEqual({});
  t.set({ reserveHours: 4 });
  t.alerts.lookAgain();
  await t.settle();
  expect(t.asked.at(-1)!.settings).toEqual({ reserveHours: 4 });
  expect(t.alertsNow()[0]!.runs[0].args).toEqual([{ reserveHours: 4 }]);
});
