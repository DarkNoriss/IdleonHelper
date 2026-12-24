// The places of the Cogs on real Frames of the day of the Sample Save, which
// says which Cog lies where. They need the published backend and are skipped
// without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  dragSeen,
  type DragExpected,
  type PlaceSeen,
  readPlaces,
} from "./cog-places";

const saved = sampleConstruction();
const FLAGS = saved.flags.filter((flag) => typeof flag === "number");
const NAMES = new Map(
  [
    ...saved.board,
    ...saved.sparePlaces,
    ...saved.sideColumns,
    ...saved.makers.flatMap(({ places }) => places),
  ].map(({ place, cog }) => [
    place,
    cog === "empty" || cog === null ? "free" : cog.name,
  ])
);
const LEFT_SIDE = Array.from({ length: 12 }, (_, i) => 228 + i);
const BOARD = Array.from({ length: 96 }, (_, i) => i);
const FIRST_PAGE = Array.from({ length: 15 }, (_, i) => 108 + i);

describe.skipIf(!hasBackend())("the places of the Cogs", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const see = async (frame: string, places: number[], isSmall = false) => {
    const game = createFrameGame(
      backend,
      join(import.meta.dir, "frames", `${frame}.png`)
    );
    const seen = new Map<number, PlaceSeen>();
    for (const place of places) {
      const [one] = await readPlaces(game, [place, place], {
        isSmall,
        flags: FLAGS,
      });
      seen.set(place, one);
    }
    return seen;
  };
  /** By the name of the Cog, every picture seen of it. */
  const pictures = (seen: Map<number, PlaceSeen>) => {
    const byName = new Map<string, Set<string>>();
    for (const [place, { picture }] of seen) {
      if (!picture.includes(null)) {
        const name = NAMES.get(place)!;
        byName.set(
          name,
          (byName.get(name) ?? new Set()).add(picture.join(" "))
        );
      }
    }
    return byName;
  };

  test("a Cog has one picture on the board and on a Spare place, and no other has it", async () => {
    const byName = pictures(
      await see("cogs-page-1", [...BOARD, ...FIRST_PAGE])
    );
    expect(byName.size).toBeGreaterThan(12);
    const all = [...byName].filter(([name]) => !name.startsWith("Player"));
    for (const [name, seen] of all) {
      expect([name, seen.size]).toEqual([name, 1]);
    }
    expect(new Set(all.map(([, seen]) => [...seen][0])).size).toBe(all.length);
  });

  test("a Small cog has one in a Side column and on a Spare place", async () => {
    const side = pictures(await see("cogs-page-1", LEFT_SIDE, true));
    const spares = pictures(
      await see(
        "cogs-left-page-6",
        Array.from({ length: 15 }, (_, i) => 183 + i),
        true
      )
    );
    expect(side.size).toBe(7);
    let both = 0;
    for (const [name, seen] of side) {
      expect([name, seen.size]).toEqual([name, 1]);
      const there = spares.get(name);
      if (there) {
        both++;
        expect(there).toEqual(seen);
      }
    }
    expect(both).toBeGreaterThan(0);
  });

  test("a character has one at a maker and on the board", async () => {
    const makers = Array.from({ length: 12 }, (_, i) => 96 + i);
    const shelf = await see("cogs-shelf-open", [...makers, 57, 58]);
    const helm = shelf.get(57)!.picture;
    for (const place of [96, 99, 102, 107, 58]) {
      expect(shelf.get(place)!.picture).toEqual(helm);
    }
    for (const place of [98, 100, 101]) {
      expect(shelf.get(place)!.picture).toEqual(["0", "0", "0", "0", "free"]);
    }
  });

  test("nothing is read under the label of a Flag", async () => {
    const seen = await see("cogs-page-1", BOARD);
    const covered = BOARD.filter((place) =>
      seen.get(place)!.picture.includes(null)
    );
    // The labels of the four Flags at the lower right.
    expect(covered).toEqual([69, 70, 71, 81, 82, 83, 93, 94, 95]);
    // Some of the picture stays in view.
    for (const place of covered) {
      expect(seen.get(place)!.picture.some((part) => part !== null)).toBe(true);
    }
  });

  test("the printed number shows by itself on Cogs that look alike", async () => {
    // Topaz Cogs: 11.8K, and twice 0.
    const seen = await see("cogs-display-build", [1, 0, 5]);
    expect(seen.get(1)!.picture).toEqual(seen.get(0)!.picture);
    expect(seen.get(1)!.number).not.toEqual(seen.get(0)!.number);
    expect(seen.get(5)).toEqual(seen.get(0)!);
  });
});

describe("what a drag did, by its two places", () => {
  const cog = (picture: string, number = "0"): PlaceSeen => ({
    picture: [picture, picture, "same"],
    number: [number],
  });
  const FREE = cog("0");
  const plain: DragExpected = { numbers: [false, false], redrawn: false };

  test("both places changed, neither did, or only one", () => {
    const before = [cog("a"), cog("b")] as const;
    const judge = (from: PlaceSeen, to: PlaceSeen) =>
      dragSeen(before, [from, to], plain);
    expect(judge(cog("b"), cog("a"))).toBe("landed");
    expect(judge(cog("a"), cog("b"))).toBe("unchanged");
    expect(judge(FREE, cog("b"))).toBe("other");
    expect(judge(cog("b"), cog("b"))).toBe("other");
    expect(judge(cog("x"), cog("y"))).toBe("other");
  });

  test("onto a free place", () => {
    const before = [cog("a"), FREE] as const;
    expect(dragSeen(before, [FREE, cog("a")], plain)).toBe("landed");
    expect(dragSeen(before, [cog("a"), FREE], plain)).toBe("unchanged");
  });

  test("two that look alike, by the numbers that have to change", () => {
    const before = [cog("a", "5K"), cog("a", "7K")] as const;
    const numbers: DragExpected = { numbers: [true, true], redrawn: false };
    expect(dragSeen(before, [cog("a", "7K"), cog("a", "6K")], numbers)).toBe(
      "landed"
    );
    expect(dragSeen(before, before, numbers)).toBe("unchanged");
    // Nothing had to change, so nothing is told by it.
    expect(dragSeen(before, before, plain)).toBe("alike");
  });

  test("a place under a label is told by the other one", () => {
    const hidden: PlaceSeen = { picture: [null, null, null], number: [null] };
    const before = [cog("a", "1"), hidden] as const;
    const numbers: DragExpected = { numbers: [true, true], redrawn: false };
    expect(dragSeen(before, [cog("a", "2"), hidden], numbers)).toBe("landed");
    expect(dragSeen(before, before, numbers)).toBe("unchanged");
  });

  test("a piece of an Excogia may look different where it lands", () => {
    const before = [cog("quarter"), cog("a")] as const;
    const after = [cog("a"), cog("piece")] as const;
    expect(dragSeen(before, after, plain)).toBe("other");
    expect(dragSeen(before, after, { ...plain, redrawn: true })).toBe("landed");
  });
});
