// The way in and out, on a stand-in for the game. The bottom bar's buttons
// are looked for on real Frames too, cut down to that bar.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import {
  BOTTOM_BAR,
  QUICK_REF_PAGE,
  QUICK_REF_TAB,
} from "../../_shared/quick-ref-way-in";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  createConstructionSim,
  type SimOptions,
} from "./testing/construction-sim";
import { closeConstruction, openConstruction, openTab } from "./way-in";

const sim = (options: Partial<SimOptions> = {}) =>
  createConstructionSim({
    towers: Array.from({ length: 27 }, () => ({
      level: 1,
      built: 1,
      progress: 0,
    })),
    slots: Array.from({ length: 8 }, () => -1),
    salts: [0, 0, 0, 0, 0, 0],
    highest: Array.from({ length: 27 }, () => 1),
    trimmed: 0,
    save: null,
    at: "world",
    ...options,
  });

const WAY_IN = ["codex", "quick ref", "construction"];

describe("the way in", () => {
  test("goes over the Codex, with the Lava message closed first", async () => {
    const run = sim();
    await openConstruction(run.deps);
    expect(run.state.clicks).toEqual(["lava", ...WAY_IN]);
    expect(run.state.at).toBe("construction");
  });

  test("closes ATTACKS first, which covers CODEX", async () => {
    const run = sim({ attacksOpen: true });
    await openConstruction(run.deps);
    expect(run.state.clicks).toEqual(["lava", "attacks", ...WAY_IN]);
    expect(run.logs).toEqual(["info: close ATTACKS: it covers CODEX"]);
  });

  test("clicks nothing when Construction is open", async () => {
    const run = sim({ at: "construction" });
    await openConstruction(run.deps);
    expect(run.state.clicks).toEqual(["lava"]);
  });

  test("does not click CODEX when the Codex is open: that closes it", async () => {
    const run = sim({ at: "codex" });
    await openConstruction(run.deps);
    expect(run.state.clicks).toEqual(["lava", "quick ref", "construction"]);
  });

  test.each([
    ["codex", "the Codex did not open"],
    ["quick ref", "the Quick Ref tab of the Codex did not open"],
    ["construction", "Construction did not open from the Quick Ref tab"],
  ])("a lost click on %s: the reason, and another try", async (click, said) => {
    const run = sim({ loses: (one, nth) => one === click && nth === 1 });
    await openConstruction(run.deps);
    expect(run.logs).toEqual([`warn: try 1 of 3: ${said}`]);
    expect(run.state.clicks).toContain("close panels");
    expect(run.state.at).toBe("construction");
  });

  test("ends after 3 tries, each with its reason", async () => {
    const run = sim({ covered: (read) => read === "bottom bar" });
    await expect(openConstruction(run.deps)).rejects.toThrow(
      "Construction did not open in 3 tries"
    );
    expect(run.logs).toEqual(
      [1, 2, 3].map(
        (nth) => `warn: try ${nth} of 3: neither CODEX nor ATTACKS is in view`
      )
    );
    expect(run.state.clicks.filter((one) => one === "codex")).toEqual([]);
  });
});

test("a tab that cannot be told is not clicked", async () => {
  const run = sim({ at: "construction", covered: (read) => read === "tab" });
  await expect(openTab(run.deps, "cogs")).rejects.toThrow(
    "nothing was clicked"
  );
  expect(run.state.clicks).toEqual([]);
});

test("the way out is seen by CODEX with no tab in view", async () => {
  const run = sim({ at: "construction" });
  await closeConstruction(run.deps);
  expect(run.state.at).toBe("world");
  await closeConstruction(run.deps);
  expect(run.state.clicks).toEqual(["close"]);
});

describe.skipIf(!hasBackend())("on Frames", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const seenOn = async (frame: string) => {
    const seen = await createFrameGame(
      backend,
      join(import.meta.dir, `frames/${frame}.png`)
    ).look({ ...BOTTOM_BAR, tab: QUICK_REF_TAB, page: QUICK_REF_PAGE });
    return Object.entries(seen).flatMap(([name, [first]]) =>
      first ? [name] : []
    );
  };

  test("ATTACKS covers CODEX while it is open", async () => {
    expect(await seenOn("bar-buttons")).toEqual(["codex", "attacks"]);
    expect(await seenOn("bar-attacks-open")).toEqual(["attacks"]);
  });

  test("the Quick Ref tab, open", async () => {
    expect(await seenOn("codex-quick-ref")).toEqual(["tab", "page"]);
  });
});
