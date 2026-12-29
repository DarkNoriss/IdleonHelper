import { afterAll, expect, mock, test } from "bun:test";
import { saveHolder } from "../../../save/save-holder";
import { getState } from "../../../state-hub";

mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { memories } = await import("./app-memory");

afterAll(() => memories.trips.forgetGame());

test("what the trips saw goes when the player signs out: the next account is another", () => {
  const { trips } = memories;
  saveHolder.put("{}", { fromCache: false });
  trips.belongsTo(2);
  trips.sawRolls(1, 0, 1_000_000);
  trips.foundOne(26, 0);
  trips.didNotSee(27, 0, 1_000_000);
  trips.rollSent({ observation: 28, before: 2, sentAt: 5 });
  expect(getState("researchTrip").found).toEqual([26]);

  saveHolder.put(null, { fromCache: false });
  expect(getState("researchTrip")).toEqual({
    rolls: null,
    notSeen: [],
    found: [],
  });
  expect(trips.openRoll()).toBeNull();
  expect(trips.sentAt()).toBe(0);

  // A Run that still goes on puts nothing of the old account back (#803).
  trips.sawRolls(1, 0, 1_000_000);
  trips.foundOne(26, 0);
  trips.didNotSee(27, 0, 1_000_000);
  trips.rollSent({ observation: 28, before: 2, sentAt: 5 });
  expect(getState("researchTrip")).toEqual({
    rolls: null,
    notSeen: [],
    found: [],
  });
  expect(trips.openRoll()).toBeNull();
  expect(trips.sentAt()).toBe(0);
});
