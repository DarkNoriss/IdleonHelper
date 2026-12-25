/**
 * The rules of the Buildings: what the next level takes, how high each goes,
 * the Building order, and which Buildings belong in which Build slots.
 * A Building is known by its index in the game's own order.
 * @see docs/game-data/construction.md#buildings
 */
import type { AtLeast, ConstructionSave } from "@/types/construction-save";

type BuildingRule = {
  name: string;
  /** Of the build rate its levels need; the 3D Printer has its own formula. */
  base: number;
  growth: number;
  /** Which refinery salt it is paid in, 1 to 6, and how many a level. */
  salt: number;
  amount: number;
  /** The highest level before anything raises it. */
  highest: number;
};

const rule = (
  name: string,
  base: number,
  growth: number,
  salt: number,
  amount: number,
  highest: number
): BuildingRule => ({ name, base, growth, salt, amount, highest });

const PRINTER = 0;
const LIBRARY = 1;
export const COST_CRUNCHER = 5;
const TRAPPER_DRONE = 6;
const FIRST_TOWER = 9;
const FIRST_SHRINE = 18;
/** Machines, wizard towers and shrines are 9 each. */
const ROW = 9;

export const BUILDINGS: readonly BuildingRule[] = [
  rule("3D Printer", 0, 1.3, 1, 3, 11),
  rule("Talent Book Library", 200, 1.18, 1, 6, 101),
  rule("Death Note", 2250, 1.23, 2, 10, 51),
  rule("Salt Lick", 12_000, 2, 2, 20, 11),
  rule("Chest Space", 25_000, 1.27, 2, 25, 25),
  rule("Cost Cruncher", 60_000, 1.106, 3, 20, 60),
  rule("Trapper Drone", 100_000, 1.95, 3, 30, 15),
  rule("Automation Arm", 150_000, 4, 3, 50, 5),
  rule("Atom Collider", 5e7, 1.14, 6, 10, 200),
  rule("Pulse Mage", 5, 1.365, 1, 2, 50),
  rule("Fireball Lobber", 100, 1.33, 1, 4, 50),
  rule("Boulder Roller", 700, 1.276, 2, 4, 50),
  rule("Frozone Malone", 5000, 1.246, 2, 7, 50),
  rule("Stormcaller", 40_000, 1.23, 3, 5, 50),
  rule("Party Starter", 125_000, 1.222, 3, 9, 50),
  rule("Kraken Cosplayer", 400_000, 1.22, 4, 7, 50),
  rule("Poisonic Elder", 1e6, 1.21, 5, 10, 50),
  rule("Voidinator", 3.5e6, 1.4, 6, 20, 50),
  rule("Woodular Shrine", 10, 1.16, 1, 2, 100),
  rule("Isaccian Shrine", 250, 1.15, 1, 5, 100),
  rule("Crystal Shrine", 1000, 1.13, 2, 4, 100),
  rule("Pantheon Shrine", 7500, 1.115, 2, 7, 100),
  rule("Clover Shrine", 40_000, 1.11, 3, 5, 100),
  rule("Summereading Shrine", 200_000, 1.106, 3, 10, 100),
  rule("Crescent Shrine", 2e6, 1.106, 4, 12, 100),
  rule("Undead Shrine", 7e6, 1.1, 5, 14, 100),
  rule("Primordial Shrine", 6e7, 1.09, 6, 10, 100),
];

const HIGHEST = Infinity;
const MACHINES = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const TOWERS = MACHINES.map((i) => FIRST_TOWER + i);
const SHRINES = MACHINES.map((i) => FIRST_SHRINE + i);

const upTo = (buildings: readonly number[], level: number) =>
  Object.fromEntries(buildings.map((building) => [building, level]));

/** The Building order (#471): the level each step takes a Building to. A
 *  Building is in the first line whose level it has not reached. Inside a
 *  line the quickest next level comes first. */
const BUILDING_ORDER: readonly {
  step: number;
  to: Readonly<Record<number, number>>;
}[] = [
  { step: 1, to: upTo([...MACHINES, ...TOWERS, ...SHRINES], 1) },
  { step: 2, to: upTo([0, 5, 7], HIGHEST) },
  {
    step: 3,
    to: { 1: 101, 2: HIGHEST, 3: HIGHEST, 6: 20, 11: 70, 15: 90, 16: 90 },
  },
  {
    step: 4,
    to: {
      4: HIGHEST,
      ...upTo([9, 10, 12, 14], 70),
      13: 90,
      17: 40,
      ...upTo([22, 24, 25], 200),
    },
  },
  { step: 5, to: upTo([18, 19, 20, 21, 23, 26], 200) },
  { step: 5, to: { 8: HIGHEST } },
  { step: 6, to: upTo([...MACHINES, ...SHRINES], HIGHEST) },
  { step: 7, to: upTo(TOWERS, HIGHEST) },
];

const orderLine = (building: number, level: number): number =>
  BUILDING_ORDER.findIndex(({ to }) => (to[building] ?? 0) > level);

// ── What a level takes ──────────────────────────────────────────────────────

/** Build rate times hours for the level after this one. */
export const nextLevelNeed = (building: number, level: number): number => {
  const { base, growth } = BUILDINGS[building]!;
  return building === PRINTER
    ? 2 * (level + 1) ** 2 * growth ** (level + 1)
    : base * growth ** level;
};

/** Salts for the level after this one. */
export const saltPrice = (
  building: number,
  level: number,
  costCruncher: number
): number => {
  const part =
    costCruncher < 1 ? 1 : Math.max(0.2, 1 - (0.1 + (costCruncher - 1) / 100));
  return Math.floor(part * BUILDINGS[building]!.amount * (level + 1));
};

// ── Highest levels and Trimmed slots ────────────────────────────────────────

/** From this Rift progress on the total of all levels gives its bonuses. */
const MASTERY_RIFT = 40;
/** The Gambit points of Gambit bonus 9. */
const GAMBIT_9 = 2000 + 28_000 * 1.26 ** 9;
/** Minehead opponents to beat before that bonus is on. */
const MINEHEAD_18 = 18;

/** Adds up counts of which some may be unknown. */
const sum = (parts: readonly (AtLeast | number | null)[]): AtLeast => {
  let atLeast = 0;
  let exact = true;
  for (const part of parts) {
    if (part === null) {
      exact = false;
    } else if (typeof part === "number") {
      atLeast += part;
    } else {
      atLeast += part.atLeast;
      exact &&= part.exact;
    }
  }
  return { atLeast, exact };
};

const times = (part: AtLeast, by: number): AtLeast => ({
  atLeast: part.atLeast * by,
  exact: part.exact,
});

/** 1 from `from` on, 0 below, null when unknown. */
const reached = (value: number | null, from: number): number | null =>
  value === null ? null : Number(value >= from);

/** What the highest levels turn on. */
type SavedLevels = Pick<ConstructionSave, "bonuses" | "buildings">;

/** Construction Mastery: 1 when the total of all levels is this high. The game
 *  adds it up on a map load, so a level just paid may not count yet. */
const mastery = (
  { bonuses, buildings }: SavedLevels,
  from: number
): AtLeast => {
  const rift = reached(bonuses.riftProgress, MASTERY_RIFT);
  if (rift === 0) {
    return { atLeast: 0, exact: true };
  }
  const total = sum(buildings.map(({ level }) => level));
  const there = total.atLeast >= from;
  return {
    atLeast: Number(rift === 1 && there),
    exact: rift !== null && (there || total.exact),
  };
};

const towersWithoutGambit = (save: SavedLevels): AtLeast =>
  sum([
    BUILDINGS[FIRST_TOWER]!.highest,
    save.bonuses.atomCarbon === null ? null : 2 * save.bonuses.atomCarbon,
    times(mastery(save, 2500), 30),
  ]);

/** Gambit bonus 9, as 1 or 0. The points lack the account's multiplier, so
 *  too few prove nothing; a tower that is higher without it proves it. */
const gambitNine = (save: SavedLevels): AtLeast => {
  const { gambitPoints } = save.bonuses;
  const without = towersWithoutGambit(save);
  const proven =
    (gambitPoints ?? 0) >= GAMBIT_9 ||
    (without.exact &&
      TOWERS.some((i) => (save.buildings[i]?.level ?? 0) > without.atLeast));
  return { atLeast: Number(proven), exact: proven || gambitPoints === 0 };
};

/** The highest level of each Building, at least: a source the Save lacks may
 *  raise it. */
export const highestLevels = (save: SavedLevels): AtLeast[] => {
  const { bonuses } = save;
  const towers = sum([towersWithoutGambit(save), times(gambitNine(save), 100)]);
  const shrines = sum([
    BUILDINGS[FIRST_SHRINE]!.highest,
    times(mastery(save, 1500), 100),
    bonuses.sushiShrineCap,
    bonuses.menagerieShrineCap === null
      ? null
      : 10 * bonuses.menagerieShrineCap,
  ]);
  return BUILDINGS.map(({ highest }, building) => {
    if (building >= FIRST_SHRINE) {
      const coral = reached(bonuses.dancingCoral, building - FIRST_SHRINE + 1);
      return sum([shrines, coral === null ? null : 100 * coral]);
    }
    if (building >= FIRST_TOWER) {
      return towers;
    }
    return sum([
      highest,
      building === LIBRARY ? times(mastery(save, 1000), 100) : 0,
      building === TRAPPER_DRONE ? times(mastery(save, 500), 35) : 0,
    ]);
  });
};

export type TrimmedSource =
  | "nitrogenAtom"
  | "inevitableBuilder"
  | "gambit"
  | "eventShop"
  | "minehead"
  | "sapphireRhinestone";

/** How many Trimmed slots each source gives. The Sapphire Rhinestone gives 1
 *  or 2 when the lab line reaches it, which only the screen shows. */
export const trimmedSources = (
  save: ConstructionSave
): [TrimmedSource, AtLeast][] => {
  const { bonuses } = save;
  const rhinestone = bonuses.labSapphireRhinestone === 0 ? 0 : null;
  return [
    ["nitrogenAtom", sum([reached(bonuses.atomNitrogen, 1)])],
    ["inevitableBuilder", sum([reached(bonuses.legendInevitableBuilder, 1)])],
    ["gambit", gambitNine(save)],
    ["eventShop", sum([bonuses.eventTrimmedSlot])],
    ["minehead", sum([reached(bonuses.mineheadBeaten, MINEHEAD_18 + 1)])],
    ["sapphireRhinestone", sum([rhinestone])],
  ];
};

/** How many of the first Build slots are Trimmed, as far as the Save proves
 *  it. */
export const trimmedSlots = (save: ConstructionSave): AtLeast =>
  sum(trimmedSources(save).map(([, gives]) => gives));

/** How many there are by the last time the screen showed them, for
 *  `planBuildings`. Undefined when the Save says it all, or nothing was seen. */
export const trimmedSlotsSeen = (
  save: ConstructionSave,
  seen: number | null
): number | undefined => {
  const { atLeast, exact } = trimmedSlots(save);
  return seen === null || exact ? undefined : Math.max(atLeast, seen);
};

/** How many times faster a Trimmed slot builds; null when unknown. */
export const trimmedSpeed = ({ bonuses }: ConstructionSave): number | null =>
  bonuses.atomNitrogen === null || bonuses.legendInevitableBuilder === null
    ? null
    : (3 + (15 * bonuses.atomNitrogen) / 100) *
      (1 + (75 * bonuses.legendInevitableBuilder) / 100);

// ── The plan ────────────────────────────────────────────────────────────────

/** The last Build slot, which fills the Yellow Jellyfish while it is empty. */
export const JELLYFISH_SLOT = 7;
/** Build slots every account has. */
const SLOTS_BASE = 2;

export type OrderedBuilding = {
  building: number;
  /** Of the Building order, 1 to 7. */
  step: number;
  /** Once the plan's levels are finished and paid. */
  level: number;
  /** "open": a Build slot can take it. "unpaid": its next level is built and
   *  waits for salts. "locked": the game lets nobody choose it before the
   *  Building in front of it has a level. */
  state: "open" | "unpaid" | "locked";
  /** Build rate times hours: all of the next level, and what is left of it. */
  need: number;
  left: number;
  /** Of the next level: which salt, 1 to 6, and how many. */
  salt: number;
  price: number | null;
  /** Whether that many salts are left after the plan's payments. */
  payable: boolean | null;
};

export type InBuildSlot = {
  building: number;
  /** Null when the speed of the Build slot is unknown. Where `trimmed` is null
   *  it is the longest it can take. */
  hoursToFull: number | null;
};

export type PlannedBuildSlot = {
  /** 0 to 7. */
  slot: number;
  /** Null where the Save does not prove it. */
  owned: boolean | null;
  trimmed: boolean | null;
  now: InBuildSlot | "empty" | null;
  /** What belongs there after the finishing and paying. Null: leave it. */
  wanted: InBuildSlot | "empty" | null;
};

export type BuildingsPlan = {
  /** Full Buildings, each to be finished at once. */
  finish: number[];
  /** The levels to pay after that, in this order. */
  pay: { building: number; salt: number; price: number }[];
  /** Of every salt that does not cover all Unpaid levels, those just finished
   *  too. `there` is null when unknown. */
  missingSalts: { salt: number; needed: number; there: number | null }[];
  /** Every Building not at its highest level, in the Building order. */
  order: OrderedBuilding[];
  trimmedSlots: AtLeast;
  /** The 8 Build slots. The game puts a Building in the first empty one, so
   *  take out what goes and then put in from the first to the last. */
  slots: PlannedBuildSlot[];
};

/** A Building as it is while the plan goes on. */
type Standing = {
  building: number;
  level: number;
  progress: number;
  unpaid: boolean;
};

export const planBuildings = (
  save: ConstructionSave,
  {
    buildRate,
    trimmedSlots: seen,
  }: {
    /** Of the Cog board, an hour: `CogBoard.rates`. */
    buildRate: number;
    /** The Trimmed slots counted on the screen, which the Save cannot prove. */
    trimmedSlots?: number;
  }
): BuildingsPlan => {
  const { finish, highest, left, missingSalts, pay, standing } =
    finishAndPay(save);
  const order = orderBuildings(standing, highest, left);
  const trimmed =
    seen === undefined ? trimmedSlots(save) : { atLeast: seen, exact: true };

  return {
    finish,
    pay,
    missingSalts,
    order,
    trimmedSlots: trimmed,
    slots: planSlots(save, { order, standing, finish, trimmed, buildRate }),
  };
};

// ── Rounds ──────────────────────────────────────────────────────────────────

/** A Building that is Full this soon is waited for: one that stays in its
 *  Build slot after that only keeps others out of it. */
const QUICK_HOURS = 1 / 60;
/** The most times that one Run waits for such Buildings. */
export const ROUNDS = 20;

/** Those that will be Full within a minute in the Build slot the plan gives
 *  them. */
export const quickInSlots = (
  slots: readonly PlannedBuildSlot[]
): { building: number; hours: number }[] =>
  slots.flatMap(({ wanted }) =>
    wanted !== null &&
    wanted !== "empty" &&
    wanted.hoursToFull !== null &&
    wanted.hoursToFull <= QUICK_HOURS
      ? [{ building: wanted.building, hours: wanted.hoursToFull }]
      : []
  );

/** Levels of one Building to pay one after another. */
export type LevelsToPay = {
  building: number;
  /** The last one of them. */
  level: number;
  levels: number;
  /** For all of them. */
  salt: number;
  price: number;
};

/** What a Run pays that goes on while a Building fills within a minute. */
export const levelsToPay = (
  save: ConstructionSave,
  options: { buildRate: number; trimmedSlots?: number }
): LevelsToPay[] => {
  const now: ConstructionSave = {
    ...save,
    buildings: save.buildings.map((one) => ({ ...one })),
    buildSlots: [...save.buildSlots],
    salts: [...save.salts],
  };
  const toPay = new Map<number, LevelsToPay>();
  for (let round = 0; ; round++) {
    const { finish, pay, slots } = planBuildings(now, options);
    for (const building of finish) {
      Object.assign(now.buildings[building]!, { unpaid: true, progress: 0 });
      now.buildSlots = now.buildSlots.map((one) =>
        one === building ? "empty" : one
      );
    }
    for (const { building, salt, price } of pay) {
      const one = now.buildings[building]!;
      one.level = one.level! + 1;
      one.unpaid = false;
      now.salts[salt - 1]! -= price;
      const before = toPay.get(building) ?? { levels: 0, price: 0 };
      toPay.set(building, {
        building,
        level: one.level,
        levels: before.levels + 1,
        salt,
        price: before.price + price,
      });
    }
    const quick = quickInSlots(slots);
    if (quick.length === 0 || round === ROUNDS) {
      return [...toPay.values()];
    }
    for (const { building } of quick) {
      const one = now.buildings[building]!;
      one.progress = nextLevelNeed(building, one.level!);
    }
  }
};

/** What the dearest next level of any Building takes of each salt, 1 to 6: 0
 *  when none is left to build with it, null when a level it turns on cannot be
 *  read. A Building whose highest level is not exactly known counts as still
 *  buildable. */
export const dearestNextSalts = (save: SavedLevels): (number | null)[] => {
  const highest = highestLevels(save);
  const levels = new Map(
    save.buildings.map(({ building, level }) => [building, level])
  );
  const cruncher = levels.get(COST_CRUNCHER) ?? null;
  return [1, 2, 3, 4, 5, 6].map((salt) => {
    let dearest = 0;
    for (const [building, rule] of BUILDINGS.entries()) {
      if (rule.salt !== salt) {
        continue;
      }
      const level = levels.get(building) ?? null;
      if (level === null || cruncher === null) {
        return null;
      }
      const { atLeast, exact } = highest[building]!;
      if (!(exact && level >= atLeast)) {
        dearest = Math.max(dearest, saltPrice(building, level, cruncher));
      }
    }
    return dearest;
  });
};

/** What the levels to finish and to pay turn on: no Cog and no build rate. */
export type SavedPayments = SavedLevels & Pick<ConstructionSave, "salts">;

/** The `missingSalts` of `planBuildings`, without the rest of the plan. */
export const missingSaltsOf = (
  save: SavedPayments
): BuildingsPlan["missingSalts"] => finishAndPay(save).missingSalts;

/** The part of the plan before anything goes into a Build slot. */
const finishAndPay = (save: SavedPayments) => {
  const highest = highestLevels(save);
  const standing = readStanding(save);

  const finish: number[] = [];
  for (const one of standing.values()) {
    if (
      !one.unpaid &&
      one.level < highest[one.building]!.atLeast &&
      one.progress >= nextLevelNeed(one.building, one.level)
    ) {
      finish.push(one.building);
      one.unpaid = true;
      one.progress = 0;
    }
  }

  return { finish, highest, standing, ...payLevels(save, standing) };
};

/** The Buildings whose level can be read, by index. */
const readStanding = (
  save: Pick<ConstructionSave, "buildings">
): Map<number, Standing> =>
  new Map(
    save.buildings.flatMap(({ building, level, progress, unpaid }) =>
      level === null || unpaid === null
        ? []
        : [[building, { building, level, progress: progress ?? 0, unpaid }]]
    )
  );

const priceOf = (
  { building, level }: Standing,
  standing: Map<number, Standing>
): number | null => {
  const cruncher = standing.get(COST_CRUNCHER);
  return cruncher ? saltPrice(building, level, cruncher.level) : null;
};

/** Pays Unpaid levels, the cheapest first, and changes `standing` so. */
const payLevels = (
  save: Pick<ConstructionSave, "salts">,
  standing: Map<number, Standing>
): Pick<BuildingsPlan, "pay" | "missingSalts"> & {
  left: (number | null)[];
} => {
  const left = [...save.salts];
  const pay: BuildingsPlan["pay"] = [];
  const unpaid = () =>
    [...standing.values()]
      .filter((one) => one.unpaid)
      .flatMap((one) => {
        const price = priceOf(one, standing);
        const { building } = one;
        return price === null
          ? []
          : [{ building, salt: BUILDINGS[building]!.salt, price }];
      })
      .sort((a, b) => a.price - b.price || a.building - b.building);

  // One at a time: a level of Cost Cruncher makes the others cheaper.
  for (;;) {
    const next = unpaid().find(
      ({ salt, price }) => (left[salt - 1] ?? -1) >= price
    );
    if (!next) {
      break;
    }
    pay.push(next);
    left[next.salt - 1]! -= next.price;
    const paid = standing.get(next.building)!;
    paid.level++;
    paid.unpaid = false;
  }

  const needed = new Map<number, number>();
  for (const { salt, price } of unpaid()) {
    needed.set(salt, (needed.get(salt) ?? 0) + price);
  }
  const missingSalts = [...needed]
    .sort(([a], [b]) => a - b)
    .map(([salt, open]) => {
      const there = save.salts[salt - 1] ?? null;
      const spent = there === null ? 0 : there - left[salt - 1]!;
      return { salt, needed: open + spent, there };
    });
  return { pay, missingSalts, left };
};

const orderBuildings = (
  standing: Map<number, Standing>,
  highest: AtLeast[],
  salts: (number | null)[]
): OrderedBuilding[] =>
  [...standing.values()]
    .filter(({ building, level }) => level < highest[building]!.atLeast)
    .map((one) => {
      const { building, level, progress, unpaid } = one;
      const { salt } = BUILDINGS[building]!;
      const need = nextLevelNeed(building, level);
      const price = priceOf(one, standing);
      const there = salts[salt - 1] ?? null;
      const choosable =
        level > 0 ||
        building % ROW === 0 ||
        (standing.get(building - 1)?.level ?? 0) > 0;
      return {
        building,
        step: BUILDING_ORDER[orderLine(building, level)]!.step,
        level,
        state: unpaid
          ? ("unpaid" as const)
          : choosable
            ? ("open" as const)
            : ("locked" as const),
        need,
        left: unpaid ? 0 : Math.max(0, need - progress),
        salt,
        price,
        payable: price === null || there === null ? null : there >= price,
      };
    })
    .sort(
      (a, b) =>
        Number(a.payable === false) - Number(b.payable === false) ||
        orderLine(a.building, a.level) - orderLine(b.building, b.level) ||
        a.left - b.left ||
        a.building - b.building
    );

/** How many Build slots the account has at least. A taken one is proof. */
export const ownedBuildSlots = (save: ConstructionSave): AtLeast => {
  if (save.buildSlotsOwned !== null) {
    return { atLeast: save.buildSlotsOwned, exact: true };
  }
  const { gemBuildSlots, meritBuildSlots } = save.bonuses;
  const taken = save.buildSlots.findLastIndex(
    (building) => typeof building === "number"
  );
  return {
    atLeast: Math.max(
      taken + 1,
      SLOTS_BASE + (gemBuildSlots ?? 0) + Math.ceil((meritBuildSlots ?? 0) / 2)
    ),
    exact: false,
  };
};

const within = (slot: number, { atLeast, exact }: AtLeast): boolean | null =>
  slot < atLeast ? true : exact ? false : null;

const planSlots = (
  save: ConstructionSave,
  {
    order,
    standing,
    finish,
    trimmed,
    buildRate,
  }: {
    order: OrderedBuilding[];
    standing: Map<number, Standing>;
    finish: number[];
    trimmed: AtLeast;
    buildRate: number;
  }
): PlannedBuildSlot[] => {
  const owned = ownedBuildSlots(save);
  const speed = trimmedSpeed(save);
  const hours = (slot: number, left: number): number | null => {
    if (left <= 0) {
      return 0;
    }
    const times = slot < trimmed.atLeast ? speed : 1;
    return times === null ? null : left / (buildRate * times);
  };
  const leftOf = new Map(order.map(({ building, left }) => [building, left]));

  const wanted = wantedInSlots(
    save.buildSlots.map((now, slot) => {
      const unread =
        now === null || (typeof now === "number" && !standing.has(now));
      return {
        // An unknown Jellyfish may be unlocked, and the slot is worth little.
        use:
          unread || slot >= owned.atLeast
            ? "leave"
            : slot === JELLYFISH_SLOT && save.bonuses.yellowJellyfish !== 0
              ? "empty"
              : slot < trimmed.atLeast
                ? "trimmed"
                : "plain",
        holds: typeof now === "number" && !finish.includes(now) ? now : null,
      };
    }),
    order.filter(({ state }) => state === "open").map((one) => one.building)
  );

  return save.buildSlots.map((now, slot) => {
    const to = wanted[slot]!;
    return {
      slot,
      owned: within(slot, owned),
      trimmed: within(slot, trimmed),
      now:
        typeof now === "number"
          ? { building: now, hoursToFull: hoursNow(save, now, slot, hours) }
          : now,
      wanted:
        typeof to === "number"
          ? { building: to, hoursToFull: hours(slot, leftOf.get(to)!) }
          : to,
    };
  });
};

/** As the Building stands in the Save, before the plan finishes anything. */
const hoursNow = (
  save: ConstructionSave,
  building: number,
  slot: number,
  hours: (slot: number, left: number) => number | null
): number | null => {
  const { level, progress } = save.buildings[building] ?? {};
  return level == null || progress == null
    ? null
    : hours(slot, nextLevelNeed(building, level) - progress);
};

type SlotUse = {
  use: "trimmed" | "plain" | "empty" | "leave";
  /** The Building that is still in it after the finishing. */
  holds: number | null;
};

/** Which Building belongs in each Build slot; null for one to leave alone.
 *  `candidates` are those a Build slot can take, in the Building order. */
const wantedInSlots = (
  slots: SlotUse[],
  candidates: number[]
): (number | "empty" | null)[] => {
  const wanted = slots.map(({ use }): number | "empty" | null =>
    use === "leave" ? null : "empty"
  );
  const left = new Set(candidates);
  for (const { use, holds } of slots) {
    if (use === "leave" && holds !== null) {
      left.delete(holds);
    }
  }

  /** Those of `buildings` that lie in such a Build slot stay, the others go
   *  into the free ones from the first on. */
  const fill = (use: SlotUse["use"], buildings: Set<number>) => {
    for (const [slot, { use: is, holds }] of slots.entries()) {
      if (is === use && holds !== null && buildings.delete(holds)) {
        wanted[slot] = holds;
        left.delete(holds);
      }
    }
    const rest = [...buildings];
    for (const [slot, { use: is }] of slots.entries()) {
      if (is === use && wanted[slot] === "empty" && rest.length > 0) {
        const building = rest.shift()!;
        wanted[slot] = building;
        left.delete(building);
      }
    }
  };
  const count = (use: SlotUse["use"]) =>
    slots.filter((slot) => slot.use === use).length;
  const held = (use: SlotUse["use"]) =>
    slots.flatMap((slot) =>
      slot.use === use && slot.holds !== null ? [slot.holds] : []
    );

  const best = new Set([...left].slice(0, count("trimmed")));
  const before = held("trimmed");
  const same =
    before.length === best.size && before.every((one) => best.has(one));
  fill("trimmed", best);

  // While the Trimmed slots stay as they are, so does what is in the others.
  const staying = same ? held("plain").filter((one) => left.has(one)) : [];
  const next = new Set([...staying, ...left]);
  fill("plain", new Set([...next].slice(0, count("plain"))));
  return wanted;
};
