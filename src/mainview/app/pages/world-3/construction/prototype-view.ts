// PROTOTYPE (#478), throwaway: the situations the page can be in, on the real Save of 2026-12-23.
import raw from "./prototype-data.json";

export type Cog = {
  id: number;
  kind: string;
  name: string;
  h: string | null;
  a: number;
  c: number;
  d: number;
  e: number;
  f: number;
  g: number;
  j: number;
};
export type Small = { kind: string; tier: number } | null;
export type Rates = { build: number; exp: number; flaggy: number };
export type Building = {
  i: number;
  name: string;
  level: number;
  cap: number;
  unpaid: boolean;
  slot: number;
  full: boolean;
  progress: number;
  salt: number;
  cost: number;
  have: number;
  hours: number;
};
export type Flag = {
  place: string;
  price: number;
  done: number;
  flagged: boolean;
  days: number;
  daysAfter: number;
};
export const data = raw as unknown as {
  cogs: Record<string, Cog>;
  now: number[];
  after: number[];
  makersNow: number[];
  makersAfter: number[];
  colNow: Small[];
  colAfter: Small[];
  colLocked: boolean[];
  rates: Rates;
  ratesAfter: Rates;
  colOnly: Rates;
  boardOnly: Rates;
  gain: number;
  drags: number;
  colDrags: number;
  split: number[];
  flags: (Omit<Flag, "place"> & { n: number })[];
  buildings: Building[];
  slots: number[];
  trimmed: number;
  makers: { name: string; waiting: number }[];
  free: number;
  spareTotal: number;
  jewelsLeft: number;
  surplus: number[];
};

export type JobKey = "buildings" | "flags" | "trash" | "board" | "collect";
export type Job = {
  key: JobKey;
  title: string;
  setting: string;
  due: boolean;
  decision: string;
  reason: string;
  gain?: string;
  gainNote?: string;
  warn?: string;
  blocked?: string;
  pending?: boolean;
};
export type Note = { tone: "warn" | "info"; text: string };
export type Situation = {
  key: string;
  label: string;
  made?: string;
  auto: boolean;
  headline: string;
  next: string;
  planning: boolean;
  now: number[];
  after: number[];
  colNow: Small[];
  colAfter: Small[];
  colLocked: boolean[];
  boardLocked: Set<number>;
  boardFlags: Set<number>;
  colFlags: Set<number>;
  makersNow: number[];
  makersAfter: number[];
  rates: Rates;
  ratesAfter: Rates | null;
  flags: Flag[];
  buildings: Building[];
  slots: number[];
  trimmed: number;
  makers: { name: string; waiting: number }[];
  free: number;
  jewels: number;
  surplus: number[];
  jobs: Job[];
  notes: Note[];
  later: { when: string; what: string }[];
};

const UNITS = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc"];
export const num = (n: number) => {
  let u = 0,
    x = n;
  while (x >= 1000 && u < 9) {
    x /= 1000;
    u++;
  }
  return x.toFixed(x >= 100 || u === 0 ? 0 : x >= 10 ? 1 : 2) + UNITS[u];
};
export const times = (n: number) => `x${n.toFixed(2)}`;
export const span = (days: number) =>
  days < 2
    ? `${Math.max(1, Math.round(days * 24))} h`
    : days < 60
      ? `${Math.round(days)} days`
      : days < 700
        ? `${Math.round(days / 30.4)} months`
        : `${Math.round(days / 365).toLocaleString("en-US")} years`;
export const place = (p: number) =>
  `row ${Math.floor(p / 12) + 1}, column ${(p % 12) + 1}`;
export const colPlace = (k: number) =>
  `${k < 12 ? "left" : "right"} column, ${(k % 12) + 1}`;
const isP = (i: number) => data.cogs[i]?.kind === "player";
const recruits =
  data.after.filter((i) => isP(i)).length -
  data.now.filter((i) => isP(i)).length;
const flagsReal: Flag[] = data.flags.map((f) => ({
  ...f,
  place: colPlace(f.n),
}));
const KEEP = 8,
  room = data.free + data.surplus.length - recruits - KEEP,
  ultis = room - data.jewelsLeft;
const gainPct = `+${Math.round(data.gain * 100)}%`;
const SET = {
  buildings: "Let Construction Auto level Buildings",
  flags: "Let Construction Auto place Flags",
  trash: "Let Construction Auto trash Surplus Cogs",
  board: "Let Construction Auto lay the Cog board",
  collect: "Let Construction Auto collect Cogs",
};
const saltNote: Note = {
  tone: "warn",
  text: "Left to you: 6 levels are built but not paid. They need refinery salt 1 (742, you have 77), salt 3 (726, you have 0) and salt 4 (373, you have 21). Empty the Refinery in World 3. The two empty Trimmed slots stay empty until then.",
};
const slotNote: Note = {
  tone: "info",
  text: "A 7th Trimmed slot: Minehead bonus 18. Yellow Jellyfish (+25% build rate a pick): Menagerie unlock 12. Neither is owned.",
};

const jobs = (o: Partial<Record<JobKey, Partial<Job>>>): Job[] => {
  const base: Record<JobKey, Job> = {
    buildings: {
      key: "buildings",
      title: "Buildings",
      setting: SET.buildings,
      due: true,
      decision: "Finish and pay 3 Full Buildings, put them back in",
      reason:
        "Boulder Roller, Frozone Malone and Poisonic Elder are full, each wastes a Trimmed slot. 6 levels wait for salts",
      gain: "+3 levels",
      gainNote: "at once",
    },
    flags: {
      key: "flags",
      title: "Flags",
      setting: SET.flags,
      due: false,
      decision: "Nothing to do: all 4 Flags stand right",
      reason:
        "They are on the four cheapest locked places. The first is full in 16 months, in 10 with the planned board",
      blocked: "no Flag is full",
    },
    trash: {
      key: "trash",
      title: "Trash",
      setting: SET.trash,
      due: true,
      decision: `Trash ${data.surplus.length} Surplus Cogs`,
      reason: `96 others that stay are at least as good as each. ${data.free} of ${data.spareTotal} spare places are free`,
      gain: `+${data.surplus.length} places`,
      warn: "a trashed Cog is gone",
    },
    board: {
      key: "board",
      title: "Cog board",
      setting: SET.board,
      due: true,
      decision: `Lay the board: ${data.drags + data.colDrags} drags`,
      reason: `Flags first, as 5 Cog slots are locked. ${data.colDrags} Small cogs change, ${recruits} characters come from the makers, 1 keeps making Ultis`,
      gain: gainPct,
      gainNote: "of the goal",
    },
    collect: {
      key: "collect",
      title: "Collect",
      setting: SET.collect,
      due: true,
      decision: `Collect ${data.jewelsLeft} Jewel Cogs, then ${ultis} Ulti Cogs`,
      reason: `The Jewel Cogs are lost at the reset. The Ultis are the hunt for a good boost. ${KEEP} spare places stay free for the daily Small cogs`,
      gain: `${data.jewelsLeft} of 5`,
      gainNote: "Jewels left today",
    },
  };
  return (["buildings", "flags", "trash", "board", "collect"] as const).map(
    (k) => ({ ...base[k], ...o[k] })
  );
};
const real = {
  now: data.now,
  after: data.after,
  colNow: data.colNow,
  colAfter: data.colAfter,
  colLocked: data.colLocked,
  boardLocked: new Set<number>(),
  boardFlags: new Set<number>(),
  colFlags: new Set(data.flags.filter((f) => f.flagged).map((f) => f.n)),
  makersNow: data.makersNow,
  makersAfter: data.makersAfter,
  rates: data.rates,
  ratesAfter: data.ratesAfter,
  flags: flagsReal,
  buildings: data.buildings,
  slots: data.slots,
  trimmed: data.trimmed,
  makers: data.makers,
  free: data.free,
  jewels: data.jewelsLeft,
  surplus: data.surplus,
  notes: [saltNote, slotNote],
  planning: false,
};
const LATER = [
  {
    when: "in 4 h",
    what: "Construction Auto comes back: the Ulti hunt goes on",
  },
  { when: "in about 2 h", what: "daily reset: 5 new Jewel Cogs, 2 Small cogs" },
  { when: "in about 30 h", what: "Boulder Roller is full in a Trimmed slot" },
  { when: "in about 10 months", what: "the 20th Side column place opens" },
];

const due: Situation = {
  ...real,
  key: "due",
  label: "a Cycle is due (the real Save)",
  auto: false,
  headline: "4 of 5 jobs are due",
  next: "Construction Auto is off. Started now, it takes about a minute and comes back every 4 hours",
  jobs: jobs({}),
  later: LATER,
};
const planning: Situation = {
  ...due,
  key: "planning",
  label: "the board is still being planned",
  planning: true,
  ratesAfter: null,
  headline: "Planning the Cog board, about 5 seconds",
  jobs: jobs({
    flags: {
      reason:
        "They are on the four cheapest locked places. The first is full in 16 months",
    },
    trash: { pending: true },
    board: { pending: true },
    collect: {
      decision: `Collect ${data.jewelsLeft} Jewel Cogs, then Ulti Cogs`,
      reason: "How many Ultis fit is known once the plan is",
    },
  }),
};

const k = data.ratesAfter.build / data.rates.build;
const levelled = data.buildings.map((b) =>
  b.full
    ? {
        ...b,
        level: b.level + 1,
        full: false,
        progress: 0.08,
        hours: b.hours / k,
      }
    : b.slot >= 0
      ? { ...b, hours: b.hours / k }
      : b
);
const quiet: Situation = {
  ...real,
  key: "quiet",
  label: "nothing is due, Auto is on",
  made: "times are made up",
  auto: true,
  now: data.after,
  colNow: data.colAfter,
  makersNow: data.makersAfter,
  rates: data.ratesAfter,
  buildings: levelled,
  free: KEEP,
  jewels: 0,
  surplus: [],
  flags: flagsReal.map((f) => ({ ...f, days: f.daysAfter })),
  makers: data.makers.map((x) =>
    x.name === "Ulti" ? { ...x, waiting: 3 } : x
  ),
  headline: "Nothing is due",
  next: "Construction Auto comes back in 3 h 12 min, 4 hours after its last Cycle. Nothing is full before that",
  jobs: jobs({
    buildings: {
      due: false,
      decision: "Nothing to do: 4 Buildings are levelling",
      reason: "The next one is full in 29 h. 6 levels wait for salts",
      gain: undefined,
      gainNote: undefined,
      blocked: "no Building is full",
    },
    flags: { reason: "The first is full in 10 months" },
    trash: {
      due: false,
      decision: `Wait for a newer Save`,
      reason: `${ultis} new Ulti Cogs came in 48 min ago. What they boost is known when a Save shows them`,
      gain: undefined,
      warn: undefined,
      blocked: "no Save is new enough",
    },
    board: {
      due: false,
      decision: "The board is good as it is",
      reason: "The best plan gains 0.2%. It is laid again from 1%",
      gain: undefined,
      gainNote: undefined,
      blocked: "gains under 1%",
    },
    collect: {
      due: false,
      decision: "No room: 8 free spare places are kept",
      reason:
        "They are for the daily Small cogs. Jewel Cogs: all 5 taken today",
      gain: "0 of 5",
      blocked: "no room",
    },
  }),
  later: [
    {
      when: "in 1 h 10 min",
      what: "daily reset: 5 new Jewel Cogs, 2 Small cogs",
    },
    {
      when: "in 3 h 12 min",
      what: "Construction Auto comes back: trash, then the hunt goes on",
    },
    ...LATER.slice(2),
  ],
};
const wrong: Situation = {
  ...real,
  key: "wrong",
  label: "the totals do not fit",
  made: "the failure is made up",
  auto: true,
  headline: "The Cog board was not laid: the totals on the screen do not fit",
  next: "Construction Auto tries the board again in 5 minutes, or 6 minutes after the last drag. The other jobs go on",
  notes: [
    {
      tone: "warn",
      text: "Build rate on the screen is 1.21Qi, the app expects 1.04Qi from the Save. No Cog is moved until a newer Save fits. If it still does not fit then, the app's formula is off",
    },
    saltNote,
    slotNote,
  ],
  jobs: jobs({
    buildings: {
      due: false,
      decision: "Done 2 min ago: 3 levels finished and paid",
      reason: "4 Buildings are in Trimmed slots",
      gain: undefined,
      gainNote: undefined,
      blocked: "no Building is full",
    },
    board: {
      decision: "Not laid: waits for a newer Save",
      reason: "The totals on the screen do not fit the board the app knows",
      blocked: "waits for a Save",
    },
  }),
  later: [{ when: "in 5 min", what: "the Cog board again" }, ...LATER.slice(1)],
};

// a young account: made up, to see locked places and Flags on the board itself
const Q = [
  [2.5e8, 5e7, 1.75e7, 3e5, 1e5, 31250],
  [5e7, 1e6, 187500, 8750, 1500, 625],
  [1.75e7, 312500, 15000, 225, 25, 25],
  [2.5e6, 5e4, 3250, 100, 25, 25],
];
const cost = (p: number) => {
  const x = p % 12,
    y = Math.floor(p / 12);
  return Q[Math.min(y, 7 - y)]![Math.min(x, 11 - x)]!;
};
const LIMIT = 1e5,
  RATE = 2100,
  lockedPlaces = [...Array(96).keys()]
    .filter((p) => cost(p) >= LIMIT)
    .sort((a, b) => cost(a) - cost(b));
const four = lockedPlaces.slice(0, 4),
  lockedSet = new Set(lockedPlaces);
const youngBoard = data.now.map((c, p) =>
  lockedSet.has(p) ||
  data.cogs[c]?.kind === "excogia" ||
  data.cogs[c]?.kind === "yang"
    ? -1
    : c
);
const yb = (
  i: number,
  name: string,
  level: number,
  slot: number,
  progress: number,
  hours: number
): Building => ({
  i,
  name,
  level,
  cap: 50,
  unpaid: false,
  slot,
  full: progress >= 1,
  progress,
  salt: 1,
  cost: 40,
  have: 900,
  hours,
});
const young: Situation = {
  ...real,
  key: "young",
  label: "a young account (made up)",
  made: "all of it is made up",
  auto: true,
  now: youngBoard,
  after: youngBoard,
  colNow: Array(24).fill(null),
  colAfter: Array(24).fill(null),
  colLocked: Array(24).fill(true),
  colFlags: new Set(),
  boardLocked: lockedSet,
  boardFlags: new Set(four),
  makersNow: data.makersNow,
  makersAfter: data.makersNow,
  rates: { build: 48200, exp: 9100, flaggy: RATE },
  ratesAfter: null,
  free: 21,
  jewels: 0,
  surplus: [],
  trimmed: 1,
  flags: lockedPlaces.slice(0, 8).map((p, n) => ({
    place: place(p),
    price: cost(p),
    done: n === 0 ? 1 : n < 4 ? 0.62 - n * 0.1 : 0,
    flagged: n < 4,
    days:
      n === 0
        ? 0
        : (cost(p) * (n < 4 ? 0.38 + n * 0.1 : 1)) / RATE / 24 +
          (n < 4 ? 0 : 1),
    daysAfter: 0,
  })),
  buildings: [
    yb(0, "3D Printer", 3, 0, 0.7, 2),
    yb(5, "Cost Cruncher", 11, 1, 0.4, 9),
    yb(1, "Talent Book Library", 24, 2, 0.2, 20),
    yb(2, "Death Note", 9, -1, 0, 31),
  ],
  slots: [0, 5, 1],
  makers: [
    { name: "Nooby", waiting: 6 },
    { name: "Decent", waiting: 2 },
    { name: "Superb", waiting: 0 },
    { name: "Ulti", waiting: 0 },
  ],
  headline: "1 Flag is full",
  next: "Construction Auto comes back in 14 min, at least 60 minutes after its last Cycle",
  notes: [
    {
      tone: "info",
      text: "The Side columns are locked: they open with Research. Until then they are left out of the plan",
    },
  ],
  jobs: jobs({
    buildings: {
      due: false,
      decision: "Nothing to do: 3 Buildings are levelling",
      reason: "3D Printer is full in 2 h, in the one Trimmed slot",
      gain: undefined,
      gainNote: undefined,
      blocked: "no Building is full",
    },
    flags: {
      due: true,
      decision: "Finish 1 full Flag and move it",
      reason: `${place(four[0]!)} is full. What comes in after that is lost. The Flag goes to the next cheapest place`,
      gain: "+1 place",
      blocked: undefined,
    },
    trash: {
      due: false,
      decision: "No Surplus Cogs",
      reason: "Every Cog may still be used",
      gain: undefined,
      warn: undefined,
      blocked: "none to trash",
    },
    board: {
      due: false,
      decision: "The board is good as it is",
      reason: "The best plan gains 0.4%. It is laid again from 1%",
      gain: undefined,
      gainNote: undefined,
      blocked: "gains under 1%",
    },
    collect: {
      due: false,
      decision: "8 Cogs wait, too few for a visit",
      reason:
        "Construction Auto comes for them from 10 on. Jewel Cogs are not unlocked",
      gain: undefined,
      gainNote: undefined,
    },
  }),
  later: [
    { when: "in 14 min", what: "Construction Auto comes back: 1 Flag is full" },
    { when: "in 2 h", what: "3D Printer is full in the Trimmed slot" },
    { when: "in 21 h", what: "the next Flag is full" },
  ],
};
export const SITUATIONS = [due, planning, quiet, wrong, young];

/** Does a Cog at p boost place q? Same shapes as the game. */
const OFF: Record<string, [number, number][]> = {
  adjacent: [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ],
  diagonal: [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ],
  left: [
    [-1, 0],
    [-2, 0],
    [-1, 1],
    [-1, -1],
    [-2, 1],
    [-2, -1],
  ],
  right: [
    [1, 0],
    [2, 0],
    [1, 1],
    [1, -1],
    [2, 1],
    [2, -1],
  ],
  up: [
    [0, -1],
    [0, -2],
    [-1, -1],
    [1, -1],
    [-1, -2],
    [1, -2],
  ],
  down: [
    [0, 1],
    [0, 2],
    [1, 1],
    [-1, 1],
    [1, 2],
    [-1, 2],
  ],
  corners: [
    [2, 2],
    [2, -2],
    [-2, 2],
    [-2, -2],
  ],
  around: [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
    [0, 2],
    [0, -2],
    [2, 0],
    [-2, 0],
  ],
};
export const boosts = (h: string | null, p: number, q: number) => {
  if (!h || p === q) return false;
  const x = p % 12,
    y = Math.floor(p / 12),
    X = q % 12,
    Y = Math.floor(q / 12);
  return (
    h === "everything" ||
    (h === "row"
      ? y === Y
      : h === "column"
        ? x === X
        : (OFF[h] ?? []).some(([a, b]) => x + a === X && y + b === Y))
  );
};
export const SHAPE: Record<string, [string, string]> = {
  row: ["↔", "the rest of its row"],
  column: ["↕", "the rest of its column"],
  up: ["↑", "the 6 places above it"],
  down: ["↓", "the 6 places below it"],
  left: ["←", "the 6 places left of it"],
  right: ["→", "the 6 places right of it"],
  corners: ["⁘", "4 places, two across and two down"],
  around: ["◇", "the 12 places within 2 steps"],
  adjacent: ["+", "the 4 places beside it"],
  diagonal: ["×", "the 4 places at its corners"],
  everything: ["▣", "the whole board"],
};
export const smallPct = ({ kind, tier }: { kind: string; tier: number }) => {
  const n = tier - 1;
  return Math.round(
    (25 + 25 * n * n) *
      (1 + n / 5) *
      (kind === "build" ? 4 : kind === "flaggy" ? 2 : 1)
  );
};
