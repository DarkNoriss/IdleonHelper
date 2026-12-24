// The pick on the main menu (#461, #494) on the game sim, on the fake clock
// (ADR 0043). The sim fails a test by itself at a second click on a picked
// character, a click on an empty place or in the bottom left corner, and at
// Play while another name is picked.

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { createCancellationToken } from "../utils/cancellation-token";
import { clearLogs, getLogs } from "../utils/logger";
import { keepCharacter } from "./kept-character";
import { pickCharacter } from "./pick-character";
import { isInPlayAtPlace } from "./place-in-play";
import {
  checkGameSims,
  createGameSim,
  type GameSim,
  type SimOptions,
} from "./testing/game-sim";

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

/** Longer than any pick here takes. */
const PICKED_BY = 120_000;

/** Made up: 14 characters, so three pages with two on the last. */
const NAMES = Array.from({ length: 14 }, (_, i) => `Sim_${i}`);

beforeEach(() => {
  jest.useFakeTimers({ now: 1_700_000_000_000 });
  clearLogs();
});
afterEach(() => {
  jest.useRealTimers();
  checkGameSims();
});

/** A main menu, with what was kept of the character in play before it. */
const atMainMenu = async (options: SimOptions = {}) => {
  const sim = createGameSim(options);
  const reader = sim.openLocalSave();
  const reading = await reader.read(createCancellationToken());
  reader.dispose();
  if (!reading.ok) {
    throw new Error("the sim's save is readable");
  }
  const { name, place } = await keepCharacter({
    game: sim.game(),
    control: sim.control,
    save: reading.save,
  });
  sim.toMainMenu();
  const token = createCancellationToken();
  const pick = async (during?: () => Promise<void>) => {
    const picking = pickCharacter({
      game: sim.game(),
      control: sim.control,
      token,
      character: { name, place: place! },
    });
    picking.catch(() => {});
    await during?.();
    await advance(PICKED_BY);
    return picking;
  };
  const isInPlay = async () => {
    const looking = isInPlayAtPlace({ game: sim.game(), token, place: place! });
    await advance(PICKED_BY);
    return looking;
  };
  return { sim, token, pick, isInPlay };
};

const hits = (sim: GameSim) => sim.inputs.map((input) => input.on);
const places = (sim: GameSim) =>
  hits(sim).filter((on) => on?.startsWith("place"));
const plays = (sim: GameSim) => hits(sim).filter((on) => on === "play");

describe("the right place at once", () => {
  for (const index of [0, 5, 6, 11, 12, 13]) {
    test(`place ${index} of 14`, async () => {
      const { sim, pick } = await atMainMenu({
        names: NAMES,
        inPlay: NAMES[index]!,
      });
      expect(await pick()).toEqual({ kind: "entering" });
      expect(hits(sim)).toEqual([
        "back",
        "back",
        "back",
        ...Array.from({ length: Math.floor(index / 6) }, () => "next"),
        `place ${index}`,
        "play",
      ]);
      expect(sim.shows()).toEqual({ scene: "map", name: NAMES[index]! });
    });
  }

  test("an account with one page", async () => {
    const { sim, pick } = await atMainMenu({ inPlay: "Mudkid" });
    expect(await pick()).toEqual({ kind: "entering" });
    expect(hits(sim)).toEqual(["back", "place 2", "play"]);
  });
});

describe("another name at the kept place", () => {
  test("the others follow, each once, until one has the name", async () => {
    const { sim, pick } = await atMainMenu({
      names: NAMES,
      inPlay: NAMES[13]!,
      inSave: NAMES[7]!,
    });
    expect(await pick()).toEqual({ kind: "entering" });
    expect(places(sim)).toEqual(
      [7, 0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13].map((i) => `place ${i}`)
    );
    expect(sim.shows()).toEqual({ scene: "map", name: NAMES[13]! });
  });

  test("the name nowhere: Play is not pressed, the kept place once more, none past the end", async () => {
    for (const names of [NAMES, NAMES.slice(0, 6), NAMES.slice(0, 2)]) {
      const { sim, pick } = await atMainMenu({
        names,
        inPlay: "Gone",
        inSave: names[1]!,
      });
      expect(await pick()).toEqual({ kind: "not-found" });
      // The kept one once more where an arrow can have been lost.
      expect(places(sim).toSorted()).toEqual(
        [
          ...names.map((_, i) => `place ${i}`),
          ...(names.length >= 6 ? ["place 1"] : []),
        ].toSorted()
      );
      expect(plays(sim)).toEqual([]);
      expect(sim.shows().scene).toBe("main-menu");
    }
  });

  test("a click lost on the way does not pass the right one over", async () => {
    const { sim, pick } = await atMainMenu({
      inPlay: "Pebble",
      inSave: "Mudkid",
    });
    const result = await pick(async () => {
      await advance(1000);
      sim.losePicks(1);
    });
    expect(result).toEqual({ kind: "entering" });
    expect(sim.shows()).toEqual({ scene: "map", name: "Pebble" });
  });
});

describe("an arrow that is lost", () => {
  test("on the way to a full page: the kept place comes once more at the end", async () => {
    const { sim, pick } = await atMainMenu({
      names: NAMES,
      inPlay: NAMES[7]!,
      lostNexts: 1,
    });
    expect(await pick()).toEqual({ kind: "entering" });
    // Place 1 of the page before looks the same but for the name.
    expect(places(sim).at(0)).toBe("place 1");
    expect(places(sim).at(-1)).toBe("place 7");
    expect(sim.shows()).toEqual({ scene: "map", name: NAMES[7]! });
  });

  test("on the way to a page that is not full: seen by the feet, turned once more", async () => {
    const { sim, pick } = await atMainMenu({
      names: NAMES,
      inPlay: NAMES[13]!,
      lostNexts: 1,
    });
    expect(await pick()).toEqual({ kind: "entering" });
    expect(places(sim)).toEqual(["place 13"]);
    expect(sim.shows()).toEqual({ scene: "map", name: NAMES[13]! });
  });

  test("with no name to compare: the pick that stays shows it, and it is pressed again", async () => {
    for (const index of [7, 13]) {
      const { sim, pick } = await atMainMenu({
        names: NAMES,
        inPlay: NAMES[index]!,
        lostNexts: 1,
        noBar: true,
      });
      expect(await pick()).toEqual({ kind: "entering" });
      expect(sim.shows()).toEqual({ scene: "map", name: NAMES[index]! });
    }
  });

  test("again and again, with no name to compare: the place is not picked", async () => {
    const { sim, pick } = await atMainMenu({
      names: NAMES,
      inPlay: NAMES[13]!,
      lostNexts: 9,
      noBar: true,
    });
    expect(await pick()).toEqual({ kind: "failed", step: "pick" });
    expect(places(sim)).not.toContain("place 13");
    expect(plays(sim)).toEqual([]);
  });

  test("the name nowhere: the kept place, still picked, is not clicked again", async () => {
    // Two pages, the second one empty; every arrow to it is lost.
    const { sim, pick } = await atMainMenu({
      names: NAMES.slice(0, 7),
      inPlay: "Gone",
      inSave: NAMES[6]!,
      lostNexts: 99,
    });
    expect(await pick()).toEqual({ kind: "not-found" });
    expect(plays(sim)).toEqual([]);
  });
});

describe("no panel", () => {
  test("once more from the page, and then it is there", async () => {
    const { sim, pick } = await atMainMenu({
      names: NAMES,
      inPlay: NAMES[7]!,
      lostPicks: 1,
    });
    expect(await pick()).toEqual({ kind: "entering" });
    const way = ["back", "back", "back", "next", "place 7"];
    expect(hits(sim)).toEqual([...way, ...way, "play"]);
  });

  test("twice: a failed step", async () => {
    const { sim, pick } = await atMainMenu({ lostPicks: 9 });
    expect(await pick()).toEqual({ kind: "failed", step: "pick" });
    expect(hits(sim)).toEqual(["back", "place 0", "back", "place 0"]);
  });
});

describe("Play", () => {
  test("that does nothing is pressed once more", async () => {
    const { sim, pick } = await atMainMenu({ deadPlays: 1 });
    expect(await pick()).toEqual({ kind: "entering" });
    expect(plays(sim)).toHaveLength(2);
    expect(places(sim)).toHaveLength(1);
  });

  test("that does nothing twice is a failed step", async () => {
    const { sim, pick } = await atMainMenu({ deadPlays: 9 });
    expect(await pick()).toEqual({ kind: "failed", step: "play" });
    expect(plays(sim)).toHaveLength(2);
    // A later try finds it picked: no click on it, only Play.
    expect(await pick()).toEqual({ kind: "failed", step: "play" });
    expect(places(sim)).toHaveLength(1);
    expect(plays(sim)).toHaveLength(4);
  });

  test("is not pressed again when the player picked another one meanwhile", async () => {
    const { sim, pick } = await atMainMenu({ deadPlays: 9 });
    const result = await pick(async () => {
      await advance(3000);
      expect(plays(sim)).toHaveLength(1);
      sim.playerPicks("Pebble");
    });
    expect(result).toEqual({ kind: "not-found" });
    expect(plays(sim)).toHaveLength(1);
  });
});

describe("a main menu found later", () => {
  test("the player picked the right one: only Play", async () => {
    const { sim, pick } = await atMainMenu({ inPlay: "Pebble" });
    sim.playerPicks("Pebble");
    expect(await pick()).toEqual({ kind: "entering" });
    expect(hits(sim)).toEqual(["play"]);
  });

  test("the player picked another one on some page", async () => {
    const { sim, pick } = await atMainMenu({
      names: NAMES,
      inPlay: NAMES[1]!,
    });
    sim.playerPicks(NAMES[12]!);
    expect(await pick()).toEqual({ kind: "entering" });
    expect(places(sim)).toEqual(["place 1"]);
  });

  test("the kept place is picked and has another name: it is not clicked again", async () => {
    // One page: no arrow can clear the pick.
    const { sim, pick } = await atMainMenu({
      inPlay: "Mudkid",
      inSave: "Pebble",
    });
    sim.playerPicks("Pebble");
    expect(await pick()).toEqual({ kind: "entering" });
    expect(places(sim)).toEqual(["place 0", "place 2"]);
  });

  test("no main menu, or no longer one: nothing more is clicked", async () => {
    const { sim, pick } = await atMainMenu();
    sim.playerPresses();
    expect(await pick()).toEqual({ kind: "no-menu" });
    expect(sim.inputs).toEqual([]);

    const other = await atMainMenu();
    const result = await other.pick(async () => {
      await advance(300);
      other.sim.playerPresses();
    });
    expect(result).toEqual({ kind: "no-menu" });
    expect(places(other.sim)).toEqual([]);
  });
});

test("cancelled between the pick and Play it ends without Play", async () => {
  const { sim, token, pick } = await atMainMenu();
  const picking = pick(async () => {
    await advance(600);
    expect(places(sim)).toHaveLength(1);
    token.cancel();
  });
  await expect(picking).rejects.toThrow("cancelled");
  expect(plays(sim)).toEqual([]);
});

describe("no bar on the Frame of the proof, so no name", () => {
  test("the kept place, a panel, Play, and the Players screen says it is the one", async () => {
    for (const index of [0, 7, 13]) {
      const { sim, pick, isInPlay } = await atMainMenu({
        names: NAMES,
        inPlay: NAMES[index]!,
        noBar: true,
      });
      expect(await pick()).toEqual({ kind: "entering" });
      // One on each page before it, so that the page is seen to turn.
      expect(places(sim)).toEqual([
        ...Array.from(
          { length: Math.floor(index / 6) },
          (_, page) => `place ${page * 6}`
        ),
        `place ${index}`,
      ]);
      const sent = sim.inputs.length;
      expect(await isInPlay()).toBe(true);
      expect(sim.isPlayersOpen()).toBe(false);
      expect(sim.inputs.slice(sent)).toEqual([
        expect.objectContaining({ on: "ui/players" }),
        ...Array.from({ length: 3 }, () =>
          expect.objectContaining({ on: "ui/players/page_back" })
        ),
        ...Array.from({ length: Math.floor(index / 6) }, () =>
          expect.objectContaining({ on: "ui/players/page_next" })
        ),
        { op: "key", at: expect.any(Number) },
      ]);
    }
  });

  test("another one in play is not at the kept place, on whatever page it is", async () => {
    for (const other of [1, 6, 8, 13]) {
      const { sim, isInPlay } = await atMainMenu({
        names: NAMES,
        inPlay: NAMES[7]!,
        noBar: true,
      });
      sim.playerRestarts(NAMES[other]!);
      expect(await isInPlay()).toBe(false);
      expect(sim.isPlayersOpen()).toBe(false);
    }
  });

  test("with no panel Play is not pressed", async () => {
    const { sim, pick } = await atMainMenu({ noBar: true, lostPicks: 9 });
    expect(await pick()).toEqual({ kind: "failed", step: "pick" });
    expect(plays(sim)).toEqual([]);
  });

  test("another one picked by the player is not taken for it", async () => {
    const { sim, pick } = await atMainMenu({ noBar: true });
    sim.playerPicks("Pebble");
    expect(await pick()).toEqual({ kind: "entering" });
    expect(places(sim)).toEqual(["place 0"]);
    expect(sim.shows().name).toBe("Mudkip");
  });
});

test("no name is in the log", async () => {
  const { pick } = await atMainMenu({ names: NAMES, inPlay: NAMES[8]! });
  await pick();
  const log = JSON.stringify(getLogs());
  expect(log).toContain("main menu: page 2, slot 3: right");
  for (const name of NAMES) {
    expect(log).not.toContain(name);
  }
});

describe("the sim's main menu refuses", () => {
  const refuses = async (
    what: string,
    options: SimOptions,
    act: (sim: GameSim, at: (x: number, y: number) => Promise<void>) => unknown
  ) => {
    const { sim } = await atMainMenu(options);
    const game = sim.game();
    await expect(
      (async () => act(sim, (x, y) => game.click({ x, y })))()
    ).rejects.toThrow(what);
    expect(sim.takeFaults()).toHaveLength(1);
  };

  test("a second click on the picked one", () =>
    refuses("a second click", {}, async (_, at) => {
      await at(320, 459);
      await at(320, 459);
    }));
  test("an empty place", () =>
    refuses("empty place", {}, (_, at) => at(446, 459)));
  test("the bottom left corner", () =>
    refuses("bottom left corner", {}, (_, at) => at(40, 520)));
  test("Play while another name is picked", () =>
    refuses("Play while another", {}, async (_, at) => {
      await at(194, 459);
      await at(910, 423);
    }));
  test("a click on the Players screen", () =>
    refuses("Players screen", {}, async (sim, at) => {
      sim.playerRestarts();
      await sim.game().clickWhenSeen({ image: "ui/players" });
      await at(320, 195);
    }));
});
