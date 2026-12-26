// The Script itself takes `home` and `last` to the way home (#753, ADR 0117),
// with the app's own record.

import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RawJson } from "@/types/raw-json";
import type { Game } from "../../../game/game";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { noExit } from "../../define-script";
import { createSim } from "../research/testing/game-sim";

const userData = mkdtempSync(join(tmpdir(), "sushi-script-"));
mkdirSync(join(userData, "sushi"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { default: sushi } = await import("./sushi-script");
const { sushiLeft } = await import("./app-memory");

const HOME = 251;
const TOWN = 300;
const CHARACTER = 2;

beforeEach(() => sushiLeft.set(null));

/** On its own map, where a Game restart put it with AUTO off: the shortest way
 *  home, as the Script's waits are real. */
const run = async (mode: string) => {
  const sim = createSim(
    { map: HOME, auto: "off", rolls: 0, missing: [] },
    ({ map }) =>
      ({
        data: {
          Lv0_0: [],
          Lv0_1: [],
          Lv0_2: [],
          [`PTimeAway_${CHARACTER}`]: 5,
          [`KLA_${CHARACTER}`]: [],
          [`CurrentMap_${CHARACTER}`]: map,
        },
      }) as unknown as RawJson
  );
  const { deps } = sim;
  const game: Game = {
    ...deps.game,
    // The Escape of the Script's own way to clear the screen.
    key: async (...key) => {
      await deps.clearScreen();
      return deps.game.key(...key);
    },
  };
  const result = await sushi.run({
    game,
    save: deps.save,
    token: createCancellationToken(),
    onExit: noExit,
    args: [mode],
  });
  return { sim, result };
};

test.each(["home", "last"])(
  "%s follows the record, and leaves no summary of a Cycle",
  async (mode) => {
    sushiLeft.set({ character: CHARACTER, on: [TOWN], home: HOME, auto: "on" });
    const { sim, result } = await run(mode);
    expect(sim.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [],
    });
    expect(sushiLeft.get()).toBeNull();
    sushi.onCompleted?.(result, { itemId: `item-${mode}` });
    // A line that is no summary would be left out as the session is read.
    expect(
      existsSync(join(userData, "sushi", "sessions", `item-${mode}.jsonl`))
    ).toBe(false);
  }
);

test.each(["home", "last"])("%s with no record sends nothing", async (mode) => {
  const { sim } = await run(mode);
  expect(sim.input()).toEqual([]);
  expect(sim.state.auto).toBe("off");
});
