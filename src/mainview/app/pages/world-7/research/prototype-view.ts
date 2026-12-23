// PROTOTYPE (#373), throwaway. What the Research page would know, per situation. Numbers come from
// prototype-data.json: the 2026-12-22 Save and the model of #367/#371 (prototypes/research-page-373/gen.ts).
import data from "./prototype-data.json";

export { data };
export type Lens = { o: number; t: number };
export type JobKey = "observations" | "buy" | "lenses" | "shapes";
export type Job = {
  key: JobKey;
  title: string;
  setting: string;
  /** Due, or the reason it is not. */
  due: boolean;
  decision: string;
  reason: string;
  /** Research EXP per hour right after it, and in total over 30 days. */
  now: string | null;
  later: string | null;
  /** Beside the one-use button. */
  warn: string | null;
  /** Why the one-use button cannot be pressed. */
  blocked: string | null;
};
export type Note = { tone: "warn" | "info"; text: string };
export type Situation = {
  key: string;
  label: string;
  auto: "off" | "waiting" | "running";
  headline: string;
  nextLook: string | null;
  planning: boolean;
  measured: string | null;
  rate: number | null;
  level: number;
  levelPct: number;
  rolls: number;
  points: number;
  investing: { day: number; back: number; ahead: number; from: number } | null;
  jobs: Job[];
  notes: Note[];
  snap: (typeof data.snaps)[number];
  lensesNow: Lens[];
  lensesPlan: Lens[];
  shapesPlan: typeof data.shapes;
  buys: Buy[];
};
export type Buy = { i: number; to: number; stage: string };

export const at = (i: number) =>
  `${"ABCDEFGHIJKLMNOPQRST"[i % 20]}${12 - Math.floor(i / 20)}`;
export const square = (i: number) => data.squares.find((s) => s.i === i)!;
export const LENS = ["Magnifying Glass", "Optical Monocle", "Kaleidoscope"];
export const SHAPES = [
  { name: "Purple diamond", pct: 25, color: "#c07be8" },
  { name: "Blue circle", pct: 15, color: "#6f9bf0" },
  { name: "Green square", pct: 50, color: "#7ccf6a" },
  { name: "Cyan hexagon", pct: 20, color: "#4fd0dc" },
];
export const PLACES: Record<number, string> = {
  26: "Coralcave Outskirts, World 7",
  27: "Enclave of Eyes, World 4",
  28: "map 315, World 7 (by way of map 305)",
};
/** The Buy order's answer for the 11 free points (#368). */
const BUYS: Buy[] = [
  { i: 48, to: 1, stage: "opens something" },
  { i: 71, to: 2, stage: "Research while away" },
  ...[2, 3, 4].map((to) => ({ i: 129, to, stage: "World 7 minigames" })),
  ...[2, 3, 4].map((to) => ({ i: 189, to, stage: "World 7 minigames" })),
  ...[1, 2].map((to) => ({ i: 188, to, stage: "World 7 minigames" })),
  { i: 148, to: 1, stage: "World 7 minigames" },
];
/** Squares the order passes over, with the condition that is missing. Made up for this account: none is passed over today. */
export const PASSED = [
  { i: 190, why: "needs Rift 61: tried again when the Save shows it" },
];
export const UNKNOWN_SQUARE = "O5 is not in the Buy order: not bought";

export const pct = (v: number, digits = 1) =>
  `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(digits)}%`;
export const mil = (v: number) => `${(v / 1e6).toFixed(1)}M`;
export const moved = (from: Lens[], to: Lens[]) => {
  const old = from.map((l) => `${l.o}/${l.t}`);
  return to.filter((l) => {
    const i = old.indexOf(`${l.o}/${l.t}`);
    if (i >= 0) {
      old.splice(i, 1);
    }
    return i < 0;
  }).length;
};

const [first] = data.snaps;
const last = data.curve.at(-1)!;
export const back = data.curve.findIndex(
  (c, d) => d > 1 && c.rate >= first!.rate
);
export const ahead = data.curve.findIndex((c, d) => d > 1 && c.plan >= c.kept);
const over30 = last.plan / last.kept - 1;
const onceMoves = moved(first!.lenses, data.once.lenses);

const jobs = (o: {
  snap: (typeof data.snaps)[number];
  day: number;
  estimate?: boolean;
  rolls: number;
  bought?: boolean;
  shapesDone?: boolean;
  lensesDone?: boolean;
  unreachable?: boolean;
}): Job[] => {
  const n = moved(o.snap.lenses, o.snap.proposed);
  const rateChange = o.snap.planRate / o.snap.rate - 1;
  const est = o.estimate ? " (estimate until measured)" : "";
  return [
    {
      key: "observations",
      title: "Observation trip",
      setting: "Let Research Auto find Observations",
      due: o.rolls > 0,
      decision:
        o.rolls > 0
          ? o.unreachable
            ? `Go to Enclave of Eyes and spend ${o.rolls} rolls`
            : `Go to Coralcave Outskirts and spend ${o.rolls} rolls`
          : "No trip: no roll left today",
      reason:
        o.rolls > 0
          ? "3 open Observations are missing (Coralcave Coral, Unblinking Eye, Monster Decoy). Each needs a roll of 100 or more out of 105: about 13 rolls each"
          : "3 Observations are still missing. New rolls in 14 h 20 min of the game's clock",
      now: o.rolls > 0 ? "up to +21% with all three found" : null,
      later: null,
      warn: "a roll cannot be taken back",
      blocked: o.rolls > 0 ? null : "no roll left today",
    },
    {
      key: "buy",
      title: "Grid squares",
      setting: "Let Research Auto buy Grid squares",
      due: !o.bought,
      decision: o.bought
        ? "Nothing to buy: no point left"
        : "Buy 11 levels: I10, L9 to 2, J6 to 4, J3 to 4, I3 to 2, I5",
      reason: o.bought
        ? "the next point comes with level 69"
        : "every EXP square is at its maximum, so the points follow the fixed Buy order",
      now: o.bought ? null : "no EXP",
      later: null,
      warn: "a point cannot be taken back",
      blocked: o.bought ? "no point left" : null,
    },
    {
      key: "lenses",
      title: "Lenses",
      setting: "Let Research Auto move Lenses",
      due: !o.lensesDone && n > 0,
      decision: o.lensesDone
        ? "Lenses stay where they are"
        : `Move ${n} of 14 Lenses`,
      reason: o.lensesDone
        ? "planned 3 hours ago; planned again in 21 hours, or when a level, square, Lens or find comes in"
        : o.day === 0
          ? `Insight levels are cheap on Observations with few of them, and each one raises all Research EXP. Costs EXP first${est}`
          : "the Monocles go on to the next cheap Insight levels",
      now: o.lensesDone ? null : pct(rateChange, 0),
      later: o.lensesDone ? null : o.day === 0 ? pct(over30, 0) : null,
      warn:
        o.day > 0
          ? "ends the investment until Research Auto's next plan"
          : `on its own it never lowers today's EXP: it would move ${onceMoves} Lenses, not ${n}`,
      blocked: null,
    },
    {
      key: "shapes",
      title: "Grid shapes",
      setting: "Let Research Auto move Grid shapes",
      due: !o.shapesDone,
      decision: o.shapesDone
        ? "Grid shapes stay where they are"
        : "Move the blue circle onto F6 (Better Button)",
      reason: o.shapesDone
        ? "no other place gains 0.1% or more"
        : `F6 gives more EXP than I9 and K10 lose. J10, J9 and I8, which give no EXP, lose their +15%${est}`,
      now: o.shapesDone ? null : pct(data.shapeGain, 2),
      later: o.shapesDone ? null : pct(data.shapeGain, 2),
      warn: null,
      blocked: null,
    },
  ];
};

const base = {
  notes: [] as Note[],
  planning: false,
  investing: null,
  points: 11,
  rolls: 8,
  buys: BUYS,
  shapesPlan: data.proposedShapes as typeof data.shapes,
};
const of = (d: number) => {
  const snap = data.snaps[d]!;
  return {
    snap,
    level: snap.lv,
    levelPct: snap.exp / snap.need,
    lensesNow: snap.lenses,
    lensesPlan: snap.proposed,
  };
};
const HINT: Note = {
  tone: "info",
  text: "4 Research items in the chest (Quest115) give 2 hours of Research each. Research Auto never uses them: best kept until the rate has grown",
};

const s3 = data.snaps[3]!;
export const SITUATIONS: Situation[] = [
  {
    ...base,
    ...of(0),
    key: "due",
    label: "everything due",
    auto: "off",
    headline: "Four jobs are due. Research Auto is off",
    nextLook: null,
    measured: "read on screen 22 Dec, 19:02",
    rate: first!.rate,
    jobs: jobs({ snap: first!, day: 0, rolls: 8 }),
    notes: [HINT],
  },
  {
    ...base,
    ...of(0),
    key: "first",
    label: "never run, planning",
    auto: "off",
    headline: "Working out a plan. Research Auto has not run yet",
    nextLook: null,
    planning: true,
    measured: null,
    rate: null,
    jobs: jobs({ snap: first!, day: 0, rolls: 8, estimate: true }),
    notes: [
      {
        tone: "info",
        text: "EXP per hour is not known before the first Run or a second Save: gains are in percent",
      },
      {
        tone: "warn",
        text: "No companion data: companions count as 0 in the plan",
      },
    ],
  },
  {
    ...base,
    ...of(3),
    key: "investing",
    label: "day 3 of an investment",
    auto: "waiting",
    headline: "Two jobs are due: the next Run starts within a minute",
    nextLook: "now, after the Sushi Station's Cycle",
    measured: "read on screen today, 08:14",
    rate: s3.rate,
    points: 0,
    rolls: 9,
    buys: [],
    shapesPlan: data.proposedShapes as typeof data.shapes,
    investing: { day: 3, back, ahead, from: first!.rate },
    jobs: jobs({ snap: s3, day: 3, rolls: 9, bought: true, shapesDone: true }),
  },
  {
    ...base,
    ...of(3),
    key: "idle",
    label: "nothing due",
    auto: "waiting",
    headline: "Nothing is due",
    nextLook: "in 41 min, without touching the game",
    measured: "read on screen today, 08:19",
    rate: s3.planRate,
    points: 0,
    rolls: 0,
    buys: [],
    lensesNow: s3.proposed,
    investing: { day: 3, back, ahead, from: first!.rate },
    jobs: jobs({
      snap: s3,
      day: 3,
      rolls: 0,
      bought: true,
      shapesDone: true,
      lensesDone: true,
    }),
  },
  {
    ...base,
    ...of(0),
    key: "you",
    label: "needs the player (made up)",
    auto: "off",
    headline:
      "Stopped by you. The character is in the World 7 town; it came from Coral Kelp, World 7",
    nextLook: null,
    measured: "read on screen 22 Dec, 19:02",
    rate: first!.rate,
    jobs: jobs({ snap: first!, day: 0, rolls: 8, unreachable: true }),
    notes: [
      {
        tone: "warn",
        text: "Click Coralcave Coral yourself: its sparkles did not come into view. World 7 map, Coralcave Outskirts",
      },
      {
        tone: "warn",
        text: "Character 5 has a higher Research level (70, this one 68): play on it to use its Lenses and points",
      },
      {
        tone: "warn",
        text: `K3 is passed over: ${PASSED[0]!.why}. ${UNKNOWN_SQUARE}`,
      },
      {
        tone: "info",
        text: "The last Lens plan is the best one found, not proven to be the best there is",
      },
      HINT,
    ],
  },
];
