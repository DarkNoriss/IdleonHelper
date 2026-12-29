import { describe, expect, test } from "bun:test";
import type { Lens, LensKind } from "@/types/research";
import {
  emptyPoint,
  grabPoint,
  isOnLensPanel,
  lensAt,
  lensSteps,
  middleOf,
  observationPoint,
  othersUnder,
  placesAfterLoss,
  played,
  sureGrabPoint,
  withPlaces,
} from "./lens-moves";

const KIND = {
  g: "magnifyingGlass",
  m: "opticalMonocle",
  k: "kaleidoscope",
} as const satisfies Record<string, LensKind>;

/** "g3" is a Glass on Observation 3, "g-" one on the empty clipboard. */
const lens = (text: string): Lens => ({
  kind: KIND[text[0] as keyof typeof KIND],
  observation: text[1] === "-" ? null : Number(text.slice(1)),
  x: 800,
  y: 300,
});
const lenses = (text: string): Lens[] =>
  text === "" ? [] : text.split(" ").map(lens);

const write = (list: readonly Pick<Lens, "kind" | "observation">[]): string =>
  list
    .map(({ kind, observation }) => `${kind![0]}${observation ?? "-"}`)
    .sort()
    .join(" ");

/** Plays the steps and says how many there were; fails when one goes to an
 *  Observation without a free place. */
const playAll = (from: string, to: string, capacity: number) => {
  let now = lenses(from);
  const steps = lensSteps(now, lenses(to), capacity);
  for (const step of steps) {
    if (step.to !== null) {
      const there = now.filter(({ observation }) => observation === step.to);
      expect(there.length).toBeLessThan(capacity);
    }
    expect(now[step.slot]!.observation).toBe(step.from);
    now = played(now, step);
  }
  expect(write(now)).toBe(write(lenses(to)));
  return steps;
};

describe("the moves to a layout", () => {
  test("are none when Lenses of one kind only changed slots", () => {
    expect(playAll("g1 g2 m3", "g2 g1 m3", 1)).toEqual([]);
  });

  test("move only what is not in place, whichever slot it is in", () => {
    expect(playAll("g1 g2", "g2 g3", 1)).toHaveLength(1);
  });

  test("empty a full Observation before they fill it", () => {
    const steps = playAll("g1 m2", "g2 m3", 1);
    expect(steps.map(({ to }) => to)).toEqual([3, 2]);
  });

  test("park one Lens on the clipboard when every target is full", () => {
    const steps = playAll("g1 m2", "m1 g2", 1);
    expect(steps).toHaveLength(3);
    expect(steps[0]!.to).toBeNull();
    expect(steps.at(-1)!.from).toBeNull();
  });

  test("park nothing when one free place lets a ring through first", () => {
    // Observation 1 has the one free place: 2 and 1 change Lenses through it
    // only when the Lens of 3 waits.
    expect(playAll("g1 m2 m2 k3", "m1 k1 g2 m2", 2)).toHaveLength(3);
  });

  test("take a Lens that lies on the clipboard", () => {
    expect(playAll("g- m2", "g1 m2", 1)).toHaveLength(1);
  });

  test("take a Lens off when its place is needed", () => {
    expect(playAll("m1 g2", "g1 m-", 1)).toHaveLength(2);
  });

  test("still end when there are too many ways to try them all", () => {
    const from = Array.from({ length: 14 }, (_, i) => `${"gmk"[i % 3]}${i}`);
    const to = from.map((text, i) => `${text[0]}${(i + 1) % 14}`);
    const steps = lensSteps(lenses(from.join(" ")), lenses(to.join(" ")), 1, 5);
    let now = lenses(from.join(" "));
    for (const step of steps) {
      now = played(now, step);
    }
    expect(write(now)).toBe(write(lenses(to.join(" "))));
  });
});

describe("a Lens that lies under another one", () => {
  test("is freed first: the one over it goes aside and back", () => {
    // Lens 0 alone on Observation 0, and Lens 1 left in the same place.
    const now: Lens[] = [lens("g0"), { ...lens("m-"), x: 640, y: 37 }];
    const steps = lensSteps(now, lenses("g0 m3"), 2);
    expect(steps.map(({ slot, to }) => [slot, to])).toEqual([
      [0, null],
      [1, 3],
      [0, 0],
    ]);
    expect(steps.map(({ aside }) => aside)).toEqual(["out", undefined, "back"]);
  });

  test("of two on no Observation the one on top is placed first", () => {
    const now = lenses("g- m-");
    const steps = lensSteps(now, lenses("g0 m3"), 2);
    expect(steps.map(({ slot, to }) => [slot, to])).toEqual([
      [0, 0],
      [1, 3],
    ]);
    const other = lensSteps(lenses("m- g-"), lenses("m3 g0"), 2);
    expect(other.map(({ slot }) => slot)).toEqual([0, 1]);
  });

  test("of two alike on no Observation the one on top goes in its place", () => {
    const steps = lensSteps(lenses("g- g- g-"), lenses("g0 g1 g2"), 2);
    expect(steps.map(({ slot }) => slot)).toEqual([0, 1, 2]);
  });
});

// A drop on a full Observation pushes a Lens out, and it can lie over another
// one with its own place still full (#801).
describe("a loose Lens that lies over another one, with no free place yet", () => {
  /** The first corner of an Observation, where a Lens alone on it is drawn. */
  const over = (text: string, observation: number): Lens => ({
    ...lens(text),
    x: 640 + 38 * (observation % 8),
    y: 37 + 40 * Math.floor(observation / 8),
  });
  /** Plays the steps; fails when a press would take another Lens. */
  const playPressed = (from: Lens[], to: string, capacity: number) => {
    let now = from;
    const steps = lensSteps(now, lenses(to), capacity);
    for (const step of steps) {
      expect(now[step.slot]!.observation).toBe(step.from);
      const others = othersUnder([now], step.slot, []);
      expect(sureGrabPoint(now, step.slot, others)).not.toBeNull();
      now = played(now, step);
    }
    expect(write(now)).toBe(write(lenses(to)));
    return steps;
  };

  test("goes aside on the clipboard, and to its place once that is free", () => {
    const now = [over("g-", 0), lens("m0"), lens("k5")];
    const steps = playPressed(now, "g5 m3 k0", 1);
    expect(steps.map(({ slot, from, to }) => [slot, from, to])).toEqual([
      [0, null, null],
      [1, 0, 3],
      [2, 5, 0],
      [0, null, 5],
    ]);
  });

  test("goes aside too when the layout has no place for it", () => {
    const now = [over("g-", 0), lens("m0")];
    const steps = playPressed(now, "g- m3", 1);
    expect(steps.map(({ slot, to }) => [slot, to])).toEqual([
      [0, null],
      [1, 3],
    ]);
  });

  test("leaves every press sure with two of them, each right over another Lens", () => {
    let last = 7;
    const below = (most: number): number => {
      last = (last * 48_271) % 2_147_483_647;
      return last % most;
    };
    let aside = 0;
    for (let round = 0; round < 300; round++) {
      const kinds = Array.from({ length: 8 }, () => "gmk"[below(3)]!);
      const places = (): string[] => {
        // Nine places for eight Lenses.
        const free = [17, 18, 19, 25, 26, 27, 33, 34, 35];
        return kinds.map((kind) => {
          const [o] = free.splice(below(free.length), 1);
          return `${kind}${o}`;
        });
      };
      const now = places().map(lens);
      for (const slot of [below(4), 4 + below(4)]) {
        const under = over(
          "g-",
          now[(slot + 1 + below(3)) % 8]!.observation ?? 17
        );
        now[slot] = {
          ...now[slot]!,
          observation: null,
          x: under.x + below(5) - 2,
          y: under.y + below(5) - 2,
        };
      }
      const steps = playPressed(now, places().join(" "), 1);
      aside += steps.filter(
        ({ from, to }) => from === null && to === null
      ).length;
    }
    expect(aside).toBeGreaterThan(0);
  });
});

describe("where a Lens can lie after a lost drop", () => {
  const release = observationPoint(3);

  test("only a place the press took it from gives new ones", () => {
    const here = [{ ...lens("g-"), x: 700, y: 300 }];
    const there = [{ ...lens("g-"), x: 850, y: 300 }];
    const press = grabPoint(here, 0)!;
    const after = placesAfterLoss([here, there], 0, press, release);
    expect(after.map((place) => middleOf(place, 0))).toEqual([
      release,
      middleOf(here, 0),
    ]);
  });

  test("a drop lost again moves it again", () => {
    const start = lenses("g0 m0");
    const first = grabPoint(start, 0)!;
    const [target, old] = placesAfterLoss([start], 0, first, release);
    const second = grabPoint(old!, 0)!;
    const again = placesAfterLoss([target!, old!], 0, second, release);
    expect(middleOf(again[0]!, 0)).not.toEqual(middleOf(target!, 0));
    expect(middleOf(again[0]!, 0)).toEqual({
      x: release.x + middleOf(old!, 0).x - second.x,
      y: release.y + middleOf(old!, 0).y - second.y,
    });
    expect(withPlaces([target!, old!], again, 0)).toHaveLength(3);
  });
});

describe("the Lens panel", () => {
  test("holds every place of an Observation and no Grid square", () => {
    for (let observation = 0; observation < 43; observation++) {
      expect(isOnLensPanel(observationPoint(observation))).toBe(true);
      const at = grabPoint(lenses(`g${observation}`), 0)!;
      expect(isOnLensPanel(at)).toBe(true);
    }
    // The last column and row of the Grid squares.
    expect(isOnLensPanel({ x: 29 + 30 * 19, y: 70 + 30 * 11 })).toBe(false);
  });

  test("a Lens outside it has no press, and one at its edge one inside", () => {
    expect(grabPoint([{ ...lens("g-"), x: 416, y: 300 }], 0)).toBeNull();
    const edge = [{ ...lens("g-"), x: 620, y: 300 }];
    const at = grabPoint(edge, 0)!;
    expect(isOnLensPanel(at)).toBe(true);
    expect(lensAt(edge, at)).toBe(0);
  });
});

describe("the click on an empty spot", () => {
  const gap = (at: { x: number; y: number }, { x, y }: Lens): number =>
    Math.hypot(at.x - x - 18, at.y - y - 50);

  test("is out of reach of every place where the game puts a Lens", () => {
    const at = emptyPoint([]);
    expect(isOnLensPanel(at)).toBe(true);
    for (let x = 650; x <= 900; x++) {
      for (let y = 100; y <= 325; y++) {
        expect(gap(at, { ...lens("g-"), x, y })).toBeGreaterThan(17);
      }
    }
  });

  test("goes elsewhere for a Lens that lies there", () => {
    const lying = [
      { ...lens("g-"), x: 920, y: 338 },
      { ...lens("m-"), x: 882, y: 330 },
    ];
    const at = emptyPoint(lying);
    expect(isOnLensPanel(at)).toBe(true);
    expect(at.y).toBeGreaterThan(311);
    expect(lying.every((one) => gap(at, one) > 17)).toBe(true);
  });
});

describe("a press where another Lens can lie", () => {
  // One alone on Observation 0, and another of a lower slot that is taken to
  // lie on the clipboard, and can lie where it came from.
  const now = lenses("m- g0");
  const spot = { slot: 0, lens: { ...lens("m-"), x: 640, y: 37 } };

  test("has no sure point when that one would be taken first", () => {
    expect(sureGrabPoint(now, 1, othersUnder([now], 1, []))).toEqual({
      x: 658,
      y: 87,
    });
    const under = othersUnder([now], 1, [spot]);
    expect(sureGrabPoint(now, 1, under)).toBeNull();
    expect(under({ x: 658, y: 87 }).map(({ slot }) => slot)).toEqual([0]);
  });

  test("is not sure when the Lens is drawn elsewhere with that one back", () => {
    // Both on Observation 0 in truth: they share it, 6 px each way.
    const back = { slot: 1, lens: lens("m0") };
    const pair = lenses("g0 m-");
    const at = { x: 672, y: 87 };
    expect(lensAt(pair, at)).toBe(0);
    const under = othersUnder([pair], 0, [back]);
    expect(under(at).map(({ slot }) => slot)).toEqual([1]);
  });

  test("goes beside it when a part of the Lens is free", () => {
    const beside = { slot: 0, lens: { ...spot.lens, x: 650 } };
    const at = sureGrabPoint(now, 1, othersUnder([now], 1, [beside]))!;
    expect(lensAt(now, at)).toBe(1);
    expect(Math.hypot(at.x - 668, at.y - 87)).toBeGreaterThanOrEqual(17);
  });
});

describe("where a Lens is on screen", () => {
  // Read on Frames of #365: Observation 0 and 13 of the clipboard.
  test("an Observation takes a drop in its middle", () => {
    expect(observationPoint(0)).toEqual({ x: 661, y: 91 });
    expect(observationPoint(13)).toEqual({ x: 851, y: 131 });
  });

  test("one alone is grabbed near the middle", () => {
    expect(grabPoint(lenses("g0"), 0)).toEqual({ x: 658, y: 87 });
  });

  test("two on one Observation stand 6 px each way, by slot", () => {
    const two = lenses("g0 m0");
    expect(grabPoint(two, 0)).toEqual({ x: 652, y: 81 });
    expect(grabPoint(two, 1)).toEqual({ x: 664, y: 93 });
  });

  test("one under another of a lower slot is grabbed beside it", () => {
    const over: Lens[] = [
      { ...lens("m-"), x: 700, y: 200 },
      { ...lens("g-"), x: 710, y: 200 },
    ];
    const at = grabPoint(over, 1)!;
    expect(Math.hypot(at.x - 718, at.y - 250)).toBeGreaterThan(17);
    expect(Math.hypot(at.x - 728, at.y - 250)).toBeLessThan(17);
  });

  test("a Lens put on the clipboard keeps off the ones that lie there", () => {
    const now: Lens[] = [{ ...lens("m-"), x: 682, y: 330 }, lens("g1")];
    const parked = played(now, {
      slot: 1,
      kind: "magnifyingGlass",
      from: 1,
      to: null,
    });
    const at = grabPoint(parked, 1)!;
    expect(at.y).toBe(380);
    expect(Math.abs(at.x - 700)).toBeGreaterThan(34);
  });
});

// Seen live on 28 December (#796): the press at 713, 91 was to miss the first
// Monocle by half a pixel, and took it.
describe("a loose Lens right by one that lies on the Observation", () => {
  const now: Lens[] = [
    { ...lens("m1"), x: 678, y: 37 },
    { ...lens("m-"), x: 681, y: 41 },
  ];

  test("is pressed well out of reach of the other", () => {
    const at = sureGrabPoint(now, 1, othersUnder([now], 1, []))!;
    const other = middleOf(now, 0);
    expect(Math.hypot(at.x - other.x, at.y - other.y)).toBeGreaterThan(18.4);
  });

  test("has no sure press while the other was just dropped", () => {
    const under = othersUnder([now], 1, [], 0);
    expect(sureGrabPoint(now, 1, under)).toBeNull();
    expect(under({ x: 713, y: 91 })).toEqual([{ slot: 0, way: now }]);
  });
});

test("a Lens that only a press at the edge of another would take is freed first", () => {
  // At 643, 34 every press that takes Lens 1 is within a pixel of Lens 0.
  const now: Lens[] = [lens("g0"), { ...lens("m-"), x: 643, y: 34 }];
  expect(grabPoint(now, 1)).not.toBeNull();
  expect(sureGrabPoint(now, 1, othersUnder([now], 1, []))).toBeNull();
  const steps = lensSteps(now, lenses("g0 m3"), 2);
  expect(steps.map(({ aside }) => aside)).toEqual(["out", undefined, "back"]);
});

test("a full Lens panel leaves a sure press for each Lens, whichever was dropped last", () => {
  for (const each of [1, 2, 3, 4]) {
    const now = Array.from({ length: 43 * each }, (_, i) => lens(`g${i % 43}`));
    for (const slot of now.keys()) {
      const beside = now.flatMap(({ observation }, i) =>
        i !== slot && observation === now[slot]!.observation ? [i] : []
      );
      for (const last of [null, ...beside]) {
        expect(
          sureGrabPoint(now, slot, othersUnder([now], slot, [], last))
        ).not.toBeNull();
      }
    }
  }
});
