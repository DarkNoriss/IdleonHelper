/**
 * The drags that bring the Lenses from where they are to a layout (#411): the
 * fewest, each to an Observation with a free place, since a Lens dropped on a
 * full one pushes a random other out. With every target full, one Lens waits
 * on the empty bottom row of the clipboard. Pure, for a worker (ADR 0014).
 *
 * Lenses of one kind are the same, so slots do not matter. Points are Frame
 * coordinates; a Lens's `x` and `y` are the Save's.
 *
 * @see docs/game-data/research.md, "Lenses on the Research screen"
 */
import type { Lens, LensKind } from "@/types/research";
import type { PlacedLens } from "./rules";

type Point = { x: number; y: number };

export type LensStep = {
  slot: number;
  kind: LensKind;
  /** null for a Lens on the empty clipboard. */
  from: number | null;
  to: number | null;
  /** "out": this Lens lies over the next one and goes to the clipboard for its
   *  move. "back": it returns, also when that move fails. One that was on the
   *  clipboard already has no "back": its own move comes later, if it has one. */
  aside?: "out" | "back";
};

// ── Where things are ────────────────────────────────────────────────────────

const PER_ROW = 8;
const COLUMN = 38;
const ROW = 40;
/** The title bar: the game's y is the Frame's less this. */
const TITLE_BAR = 32;

/** The Lens panel, where the game takes a drop (game code). Left of it lie the
 *  Grid squares, which take a press as a click on them. */
const PANEL = { left: 642, right: 942, top: 71, bottom: 397 };

/** Whether a press or a drop there is on the Lens panel; no other is sent. */
export const isOnLensPanel = ({ x, y }: Point): boolean =>
  x >= PANEL.left && x < PANEL.right && y >= PANEL.top && y < PANEL.bottom;

const columnOf = (observation: number): number =>
  COLUMN * (observation % PER_ROW);
const rowOf = (observation: number): number =>
  ROW * Math.floor(observation / PER_ROW);

/** The middle of an Observation: where a Lens is dropped, and where the mouse
 *  shows its panel. */
export const observationPoint = (observation: number): Point => ({
  x: 661 + columnOf(observation),
  y: 91 + rowOf(observation),
});

/** How the game draws the Lenses that share an Observation, in slot order. */
const SHARED: readonly { scale: number; offsets: readonly Point[] }[] = [
  { scale: 1, offsets: [{ x: 0, y: 0 }] },
  {
    scale: 0.82,
    offsets: [
      { x: -6, y: -6 },
      { x: 6, y: 6 },
    ],
  },
  {
    scale: 0.74,
    offsets: [
      { x: -8, y: -4 },
      { x: 7, y: -6 },
      { x: 6, y: 7 },
    ],
  },
  {
    scale: 0.7,
    offsets: [
      { x: -9, y: -8 },
      { x: 7, y: -8 },
      { x: -9, y: 8 },
      { x: 7, y: 8 },
    ],
  },
];

/** From a Lens's own corner to its middle on the Frame. */
const MIDDLE = { x: 18, y: 18 + TITLE_BAR };
/** The game takes a press this close to the middle of a full-sized Lens. */
const REACH = 17;
/** A press this close to the edge of a Lens's reach may take it or not: the
 *  mouse can be a pixel off (#796). */
const EDGE = 1.5;
/** A Lens that was just dropped is still drawn larger, and is taken from as
 *  much farther away: a press grows it to 135% (game code). */
const JUST_DROPPED = 1.4;

type Drawn = Point & { reach: number };

/** The middle of every Lens, and how far from it a press takes it. */
const drawn = (lenses: readonly Lens[]): Drawn[] => {
  const shared = new Map<number, number[]>();
  lenses.forEach(({ observation }, slot) => {
    if (observation !== null) {
      shared.set(observation, [...(shared.get(observation) ?? []), slot]);
    }
  });
  return lenses.map(({ observation, x, y }, slot) => {
    if (observation === null) {
      return { x: x + MIDDLE.x, y: y + MIDDLE.y, reach: REACH };
    }
    const here = shared.get(observation)!;
    const { scale, offsets } =
      SHARED[Math.min(here.length, SHARED.length) - 1]!;
    const offset = offsets[Math.min(here.indexOf(slot), offsets.length - 1)]!;
    return {
      x: 640 + columnOf(observation) + offset.x + MIDDLE.x,
      y: 37 + rowOf(observation) + offset.y + MIDDLE.y,
      reach: REACH * scale,
    };
  });
};

/** Tried around the middle of a Lens that lies under another one. */
const BESIDE: readonly Point[] = [
  { x: 0, y: 0 },
  ...[8, 11, 14].flatMap((by) => [
    { x: by, y: 0 },
    { x: -by, y: 0 },
    { x: 0, y: by },
    { x: 0, y: -by },
  ]),
];

/** Tried too for a press that takes no other Lens: farther from one that lies
 *  askew of it. */
const ASKEW: readonly Point[] = [11, 14].flatMap((by) =>
  [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15].map((part) => ({
    x: by * Math.cos((part * Math.PI) / 8),
    y: by * Math.sin((part * Math.PI) / 8),
  }))
);

const isIn = (at: Point, { x, y, reach }: Drawn, by = reach): boolean =>
  Math.hypot(at.x - x, at.y - y) < by;

const takenAt = (all: readonly Drawn[], at: Point): number | null => {
  const slot = all.findIndex((lens) => isIn(at, lens));
  return slot < 0 ? null : slot;
};

/** The slot of the Lens a press takes, the first in reach; null for none. */
export const lensAt = (lenses: readonly Lens[], at: Point): number | null =>
  takenAt(drawn(lenses), at);

/** Whole points on the Lens panel in reach of the Lens of `slot`: a press is
 *  sent in whole numbers, and a Save's need not be. */
const pointsOn = (
  lenses: readonly Lens[],
  slot: number,
  beside: readonly Point[] = BESIDE
): Point[] => {
  const own = drawn(lenses)[slot]!;
  return beside
    .map(({ x, y }) => ({
      x: Math.round(own.x + x),
      y: Math.round(own.y + y),
    }))
    .filter((at) => isOnLensPanel(at) && isIn(at, own));
};

/** Whether a press on the Lens panel can take the Lens of `slot` once no other
 *  lies over it: not when the player dropped it beside the panel. */
export const isOnReach = (lenses: readonly Lens[], slot: number): boolean =>
  pointsOn(lenses, slot).length > 0;

/** Whether no Script can move a Lens: it lies on no Observation and outside the
 *  Lens panel, so only the player can (ADR 0112). One with no place known is a
 *  Lens the game has yet to give. */
export const isOutOfReach = ({
  kind,
  observation,
  x,
  y,
}: PlacedLens & Partial<Point>): boolean =>
  kind !== null &&
  observation === null &&
  x !== undefined &&
  y !== undefined &&
  !isOnReach([{ kind, observation, x, y }], 0);

/** The points on the Lens panel where a press takes the Lens of `slot`: the
 *  game takes the first slot in reach. */
const grabPoints = (
  lenses: readonly Lens[],
  slot: number,
  beside?: readonly Point[]
): Point[] => {
  const all = drawn(lenses);
  return pointsOn(lenses, slot, beside).filter(
    (at) => takenAt(all, at) === slot
  );
};

/** Where a press takes the Lens of `slot`; null when every press there takes
 *  another one, or is off the Lens panel. */
export const grabPoint = (
  lenses: readonly Lens[],
  slot: number
): Point | null => grabPoints(lenses, slot)[0] ?? null;

/** The middle of a Lens. */
export const middleOf = (lenses: readonly Lens[], slot: number): Point => {
  const { x, y } = drawn(lenses)[slot]!;
  return { x, y };
};

/** A Lens that a press can take, and how the Lenses lie then. */
export type Taken = { slot: number; way: Lens[] };

/**
 * The other Lenses that a press meant for the Lens of `slot` can take, at a
 * point. That Lens lies as in one of `places`, and at most one other lies at
 * one of `spots` in place of where it is taken to be: a press takes one Lens,
 * so two others elsewhere add nothing. A Lens whose reach ends close to the
 * point counts too, and `justDropped` reaches farther (#796).
 */
export const othersUnder = (
  places: readonly Lens[][],
  slot: number,
  spots: readonly { slot: number; lens: Lens }[],
  justDropped: number | null = null
): ((at: Point) => Taken[]) => {
  const canBeTaken = (
    all: readonly Drawn[],
    at: Point,
    /** Whether the Lens of `slot` lies there for certain. */
    isThere: boolean
  ): number[] => {
    const own = all[slot]!;
    const isSure = isThere && isIn(at, own, own.reach - EDGE);
    return all.flatMap((lens, i) =>
      i !== slot &&
      !(isSure && slot < i) &&
      isIn(at, lens, lens.reach * (i === justDropped ? JUST_DROPPED : 1) + EDGE)
        ? [i]
        : []
    );
  };
  const known = places.map((way) => ({ way, all: drawn(way) }));
  const moved = spots
    .filter((spot) => spot.slot !== slot)
    .map((spot) => {
      const way = places[0]!.map((lens, i) =>
        i === spot.slot ? spot.lens : lens
      );
      return { way, all: drawn(way) };
    });
  return (at) => {
    const isAlwaysThere = known.every(({ all }) => isIn(at, all[slot]!));
    return [
      ...known.flatMap(({ way, all }): Taken[] =>
        canBeTaken(all, at, true).map((taken) => ({ slot: taken, way }))
      ),
      ...moved.flatMap(({ way, all }): Taken[] =>
        canBeTaken(all, at, isAlwaysThere).map((taken) => ({
          slot: taken,
          way,
        }))
      ),
    ];
  };
};

/** The points where a press takes the Lens of `slot`, best first. */
export const pressPoints = (lenses: readonly Lens[], slot: number): Point[] =>
  grabPoints(lenses, slot, [...BESIDE, ...ASKEW]);

/** A press that takes the Lens of `slot` as it lies in `lenses`, and no other
 *  however they lie; null when there is no such point. */
export const sureGrabPoint = (
  lenses: readonly Lens[],
  slot: number,
  others: (at: Point) => readonly Taken[]
): Point | null =>
  pressPoints(lenses, slot).find((at) => others(at).length === 0) ?? null;

/** Rows and columns of the clipboard under the Observations. */
const EMPTY_X = [900, 880, 850, 820, 790, 760, 730, 700, 670, 650];
const EMPTY_Y = [380, 393, 355, 325];
/** The usual click: out of reach of a new Lens wherever the game puts it, since
 *  the Save need not show one yet, and of a pushed-out one. */
const EMPTY_SPOT = { x: 938, y: 388 };

/** Where a click shows the total rate: on the Lens panel, on no Observation, and
 *  where none of these Lenses can be taken by it. */
export const emptyPoint = (lying: readonly Lens[]): Point => {
  const loose = drawn(lying.filter(({ observation }) => observation === null));
  const spot = [
    EMPTY_SPOT,
    ...EMPTY_Y.flatMap((y) => EMPTY_X.map((x) => ({ x, y }))),
  ].find(({ x, y }) =>
    loose.every((lens) => Math.hypot(x - lens.x, y - lens.y) > REACH + 2)
  );
  if (spot === undefined) {
    throw new Error(
      "the Lenses leave no empty spot on the clipboard to click: move some by hand"
    );
  }
  return spot;
};

/** The empty bottom row of the clipboard. */
const PARK_Y = 380;
const PARK_X = [700, 740, 780, 820];

/** Where a Lens is put down on the empty clipboard, off the ones there. */
export const parkPoint = (lenses: readonly Lens[]): Point => {
  const lying = drawn(lenses).filter((_, i) => lenses[i]!.observation === null);
  const x =
    PARK_X.find((at) =>
      lying.every(
        (other) => Math.hypot(at - other.x, PARK_Y - other.y) > 2 * REACH
      )
    ) ?? PARK_X[0]!;
  return { x, y: PARK_Y };
};

/** Where a step's drag ends. */
export const dropPoint = (lenses: readonly Lens[], step: LensStep): Point =>
  step.to === null ? parkPoint(lenses) : observationPoint(step.to);

/** The Lenses with one on no Observation, its middle at `middle`. */
export const lyingAt = (
  lenses: readonly Lens[],
  slot: number,
  middle: Point
): Lens[] =>
  lenses.map((lens, i) =>
    i === slot
      ? {
          ...lens,
          observation: null,
          x: middle.x - MIDDLE.x,
          y: middle.y - MIDDLE.y,
        }
      : lens
  );

/**
 * Where the Lenses are when the game took the Lens of a step and lost its drop
 * (#757): it goes by where the mouse is when it gets to the release, and by
 * then that can be elsewhere. The Lens lies on no Observation, where the game
 * drew it last: at the target, or still where it was taken.
 */
export const lostDrop = (
  lenses: readonly Lens[],
  { slot, from }: Pick<LensStep, "slot" | "from">,
  press: Point,
  release: Point
): { atTarget: Lens[]; atStart: Lens[] } => {
  const { x, y } =
    from === null
      ? lenses[slot]!
      : { x: 640 + columnOf(from), y: 37 + rowOf(from) };
  const lying = (dx: number, dy: number): Lens[] =>
    lyingAt(lenses, slot, { x: x + MIDDLE.x + dx, y: y + MIDDLE.y + dy });
  return {
    atTarget: lying(release.x - press.x, release.y - press.y),
    atStart: lying(0, 0),
  };
};

/** `one`, and `more` of what is not in it: places a Lens can lie at. */
export const withPlaces = (
  one: readonly Lens[][],
  more: readonly Lens[][],
  slot: number
): Lens[][] => {
  const all = [...one];
  for (const lenses of more) {
    const { observation, x, y } = lenses[slot]!;
    const isIn = all.some((other) => {
      const there = other[slot]!;
      return (
        there.observation === observation &&
        (observation !== null || (there.x === x && there.y === y))
      );
    });
    if (!isIn) {
      all.push(lenses);
    }
  }
  return all;
};

/**
 * Where else the Lens of `slot` can lie after a drag whose drop may be lost,
 * by where it could lie before: only a place from which the press took it gives
 * new ones. The places at the target come first.
 */
export const placesAfterLoss = (
  places: readonly Lens[][],
  slot: number,
  press: Point,
  release: Point
): Lens[][] => {
  const lost = places
    .filter((lenses) => lensAt(lenses, press) === slot)
    .map((lenses) =>
      lostDrop(
        lenses,
        { slot, from: lenses[slot]!.observation },
        press,
        release
      )
    );
  return [
    ...lost.map(({ atTarget }) => atTarget),
    ...lost.map(({ atStart }) => atStart),
  ];
};

/** The Lenses after a step the game took. */
export const played = (lenses: readonly Lens[], step: LensStep): Lens[] => {
  const at = dropPoint(lenses, step);
  return lenses.map((lens, slot) =>
    slot === step.slot
      ? {
          ...lens,
          observation: step.to,
          x: at.x - MIDDLE.x,
          y: at.y - MIDDLE.y,
        }
      : lens
  );
};

// ── The steps ───────────────────────────────────────────────────────────────

/** A Lens that is not where the layout wants one of its kind. */
type Misplaced = { slot: number; kind: LensKind; from: number | null };
/** A place the layout wants a Lens of this kind in. */
type Wanted = { kind: LensKind; to: number | null };

type State = {
  misplaced: readonly Misplaced[];
  wanted: readonly Wanted[];
  /** Lenses on each Observation. */
  on: ReadonlyMap<number, number>;
};

type Choice = { step: LensStep; parks: boolean; next: State };

const split = (
  lenses: readonly Lens[],
  layout: readonly PlacedLens[]
): { misplaced: Misplaced[]; wanted: Wanted[] } => {
  const wanted = layout.flatMap(({ kind, observation }) =>
    kind === null ? [] : [{ kind, to: observation }]
  );
  // Of two alike the higher slot stays: a press takes the lower one first, so
  // that one can be taken again when its drop is lost.
  const misplaced = lenses
    .map(({ kind, observation }, slot) => ({ slot, kind, from: observation }))
    .reverse()
    .flatMap(({ slot, kind, from }): Misplaced[] => {
      const at = wanted.findIndex(
        (place) => place.kind === kind && place.to === from
      );
      if (at >= 0) {
        wanted.splice(at, 1);
        return [];
      }
      return kind === null ? [] : [{ slot, kind, from }];
    })
    .reverse();
  return { misplaced, wanted };
};

const withOne = <T>(list: readonly T[], at: number, value: T): T[] =>
  list.map((item, i) => (i === at ? value : item));

/** Every step from here, one of each sort: first the Lenses that lie on no
 *  Observation and earn nothing, then those that also free a place another Lens
 *  waits for, last the ones to the empty clipboard. */
const choices = (
  { misplaced, wanted, on }: State,
  capacity: number
): Choice[] => {
  const isFull = (o: number): boolean => (on.get(o) ?? 0) >= capacity;
  const isAwaited = (from: number | null): boolean =>
    from !== null && wanted.some(({ to }) => to === from);
  const moved = (from: number | null, to: number | null) => {
    const after = new Map(on);
    if (from !== null) {
      after.set(from, (after.get(from) ?? 0) - 1);
    }
    if (to !== null) {
      after.set(to, (after.get(to) ?? 0) + 1);
    }
    return after;
  };
  const seen = new Set<string>();
  const isNew = (key: string): boolean =>
    seen.has(key) ? false : Boolean(seen.add(key));
  const direct = wanted.flatMap(({ kind, to }, w) =>
    to !== null && isFull(to)
      ? []
      : misplaced.flatMap((lens, l): Choice[] =>
          lens.kind === kind && isNew(`${kind} ${lens.from} ${to}`)
            ? [
                {
                  step: { slot: lens.slot, kind, from: lens.from, to },
                  parks: false,
                  next: {
                    misplaced: misplaced.filter((_, i) => i !== l),
                    wanted: wanted.filter((_, i) => i !== w),
                    on: moved(lens.from, to),
                  },
                },
              ]
            : []
        )
  );
  const parks = misplaced.flatMap((lens, l): Choice[] =>
    isAwaited(lens.from) && isNew(`${lens.kind} ${lens.from} park`)
      ? [
          {
            step: { ...lens, to: null },
            parks: true,
            next: {
              misplaced: withOne(misplaced, l, { ...lens, from: null }),
              wanted,
              on: moved(lens.from, null),
            },
          },
        ]
      : []
  );
  return [
    ...direct.sort(
      (a, b) =>
        Number(b.step.from === null) - Number(a.step.from === null) ||
        Number(isAwaited(b.step.from)) - Number(isAwaited(a.step.from))
    ),
    ...parks,
  ];
};

const keyOf = ({ misplaced, wanted }: State): string =>
  [
    ...misplaced.map(({ kind, from }) => `${kind} ${from}`).sort(),
    "to",
    ...wanted.map(({ kind, to }) => `${kind} ${to}`).sort(),
  ].join();

/** States a search looks at before it takes the first way that ends. A count,
 *  not a time: the same Lenses give the same steps anywhere. */
const STATE_LIMIT = 20_000;

/**
 * The same steps, but none whose press would take another Lens. One that lies
 * over the Lens meant and is on an Observation goes aside, and back after. One
 * that is on none has its own step played first, or, alike, goes in its place;
 * when its place is still full, or it has none, it goes aside on the clipboard,
 * once (#801). Two that stay in each other's way keep their step: the player
 * sees that no press takes the Lens, and sends none.
 */
const uncovered = (
  lenses: readonly Lens[],
  steps: readonly LensStep[],
  capacity: number
): LensStep[] => {
  let now = [...lenses];
  const all: LensStep[] = [];
  let ahead = [...steps];
  /** Where the Lenses that are aside go back to. */
  const keptFor: (number | null)[] = [];
  /** Lenses on no Observation that were put elsewhere on the clipboard. */
  const putAside = new Set<number>();
  const add = (step: LensStep): void => {
    all.push(step);
    now = played(now, step);
  };
  /** The Lens in the way of a press on `slot`; null for none, or when none can
   *  be told. */
  const overOf = (slot: number): number | null => {
    const others = othersUnder([now], slot, []);
    if (sureGrabPoint(now, slot, others) !== null) {
      return null;
    }
    const over = others(middleOf(now, slot))[0]?.slot ?? null;
    return over !== null && now[over]!.kind === null ? null : over;
  };
  const hasRoom = (to: number | null): boolean =>
    to === null ||
    now.filter(({ observation }) => observation === to).length +
      keptFor.filter((observation) => observation === to).length <
      capacity;

  const play = (given: LensStep): void => {
    let step = given;
    const aside: LensStep[] = [];
    for (;;) {
      const over = overOf(step.slot);
      const { kind, observation } = now[over ?? step.slot]!;
      if (over === null || kind === null) {
        break;
      }
      const lens = { slot: over, kind };
      if (observation !== null) {
        add({ ...lens, from: observation, to: null, aside: "out" });
        aside.push({ ...lens, from: null, to: observation, aside: "back" });
        keptFor.push(observation);
        continue;
      }
      // A move aside is for that Lens alone, not for one like it.
      if (kind === step.kind && step.from === null && step.to !== null) {
        const under = step.slot;
        ahead = ahead.map((other) =>
          other.slot === over ? { ...other, slot: under } : other
        );
        step = { ...step, slot: over };
        continue;
      }
      const own = ahead.find(({ slot }) => slot === over);
      if (own !== undefined && hasRoom(own.to)) {
        ahead = ahead.filter((other) => other !== own);
        play(own);
        continue;
      }
      if (putAside.has(over)) {
        break;
      }
      putAside.add(over);
      play({ ...lens, from: null, to: null, aside: "out" });
    }
    add(step);
    for (const back of aside.reverse()) {
      add(back);
      keptFor.pop();
    }
  };
  for (let step = ahead.shift(); step !== undefined; step = ahead.shift()) {
    play(step);
  }
  return all;
};

/** The drags to `layout`, but none for a Lens that lies outside the Lens panel:
 *  a place on an Observation is for the others of its kind. It has the same
 *  Lenses by kind and no more than `capacity` on an Observation. A Lens of an
 *  unknown kind stays. */
export const lensSteps = (
  lenses: readonly Lens[],
  layout: readonly PlacedLens[],
  capacity: number,
  limit = STATE_LIMIT
): LensStep[] => {
  const wanted = [...layout];
  const movable = lenses.map((lens): Lens => {
    if (!isOutOfReach(lens)) {
      return lens;
    }
    const stays = wanted.findIndex(
      ({ kind, observation }) => kind === lens.kind && observation === null
    );
    wanted.splice(
      stays >= 0
        ? stays
        : wanted.findLastIndex((one) => one.kind === lens.kind),
      1
    );
    return { ...lens, kind: null };
  });
  return uncovered(
    lenses,
    fewestSteps(movable, wanted, capacity, limit),
    capacity
  );
};

const fewestSteps = (
  lenses: readonly Lens[],
  layout: readonly PlacedLens[],
  capacity: number,
  limit: number
): LensStep[] => {
  const on = new Map<number, number>();
  for (const { observation } of lenses) {
    if (observation !== null) {
      on.set(observation, (on.get(observation) ?? 0) + 1);
    }
  }
  const start: State = { ...split(lenses, layout), on };

  let looked = 0;
  const search = (
    state: State,
    parks: number,
    dead: Set<string>
  ): LensStep[] | null => {
    if (state.wanted.length === 0) {
      return [];
    }
    const key = `${parks} ${keyOf(state)}`;
    if (dead.has(key) || ++looked > limit) {
      return null;
    }
    for (const choice of choices(state, capacity)) {
      if (choice.parks && parks === 0) {
        break;
      }
      const rest = search(choice.next, parks - (choice.parks ? 1 : 0), dead);
      if (rest !== null) {
        return [choice.step, ...rest];
      }
    }
    dead.add(key);
    return null;
  };
  for (
    let parks = 0;
    parks <= start.misplaced.length && looked <= limit;
    parks++
  ) {
    const found = search(start, parks, new Set());
    if (found !== null) {
      return found;
    }
  }

  // Too many ways to try them all: the first choice each time also ends.
  const steps: LensStep[] = [];
  for (let state = start; state.wanted.length > 0;) {
    const choice = choices(state, capacity)[0];
    if (choice === undefined) {
      throw new Error("the layout has more Lenses than its places hold");
    }
    steps.push(choice.step);
    state = choice.next;
  }
  return steps;
};
