// PROTOTYPE (#547), throwaway: what the Minehead page says, by situation. Numbers from prototype-data.json (gen.ts).
import data from "./prototype-data.json";

export const num = (n: number) => Math.round(n).toLocaleString("en-US");
export const short = (n: number) => (n >= 1e12 ? `${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}K` : String(Math.round(n)));
export const pct = (p: number) => (p < 0.001 ? "under 0.1%" : p < 0.01 ? `${(p * 100).toFixed(1)}%` : p > 0.99 ? "over 99%" : `${Math.round(p * 100)}%`);
export const span = (hours: number) => (hours < 1 ? `about ${Math.round(hours * 60)} minutes` : hours < 36 ? `about ${Math.round(hours)} hours` : `about ${Math.round(hours / 24)} days`);

export type Buy = { name: string; from: number; to: number; cost: number; why?: string };
export type Cell = { share: number; stop: number; gold: boolean; btn: number; spend: boolean };
export type Hand = { lives: number; cells: Cell[] }[];
export type JobKey = "buy" | "play";
export type Note = { tone: "info" | "warn" | "danger"; text: string };

const NAMES = "Bronzehead,Gemhead,Yarnhead,Sashimihead,Bleckhead,Saturnhead,Basshead,Kelphead,Snouthead,Threadhead,Clownhead,Goldhead,Maizehead,Ironhead,Purrhead,Screamhead,Ballhead,Grosshead,Blindhead,Detahead,Brainhead,Raspberryhead,Leopahead,Baldhead,Royalhead,Stouthead,Chillhead,Summerhead,Tentahead,Humungohead,Mr. Minehead,Boghead".split(",");
const REWARDS = ["x1.10 damage and drop rate", "+2% Research AFK", "+1 Lens", "+40 levels for Blooming Axe", "+1% damage per Weapon Power", "Bubba's upgrades cost half", "x1.5 Mine Currency", "one more Atom", "+2 Exotic Market buys a week", "+80 blessing levels", "+3% Research AFK", "x1.25 Sushi bucks", "+1 Lens", "+30 Grind Time levels a day", "+2% grand discovery per Spelunking level", "+10 Kattlekruk bubble levels a day", "Magnesium Atom +20 days", "x1.05 Chemical Plants", "+1 Trimmed Construction slot", "x1.25 Monument AFK hours", "+1 Lens", "+2% Hat Rack bonus", "x1.5 daily amber"];
export const OPPONENTS = NAMES.map((name, i) => ({
  n: i + 1, name, reward: REWARDS[i] ?? "no bonus yet",
  hp: (5 + 2 * i + i * i) * 1.8 ** i * 1.85 ** Math.floor(Math.max(0, i - 4) / 3) * 4 ** Math.floor(Math.max(0, i - 5) / 7) * 1.01 ** Math.max(0, i - 9),
  charges: Math.max(1, -2 + Math.floor(i / 3) + Math.floor(i / 7) + Math.floor(i / 13) + Math.min(1, Math.floor(i / 15)) + Math.floor(i / 17)),
}));

const pace = data.now.perHour;
/** 98 of the 99 buys of 2026-12-24, as #539 lists them; the last came after the first win. */
const BANK: Buy[] = [["Grid Expansion", 5, 7, 706e3], ["Big Hit Combos", 13, 26, 1.26e6], ["Golden Tiles", 2, 4, 107e3], ["Mega Damage I", 66, 89, 1.06e6], ["Base Damage II", 51, 77, 1.13e6], ["Bettah Numbahs", 56, 72, 628e3], ["Final Round Fury", 5, 9, 84e3], ["Legal Cheating Button", 0, 1, 704e3], ["Base Damage I", 96, 102, 182e3], ["Multiplier Madness", 0, 1, 11e3], ["Moar Moar Multi's", 0, 3, 106e3], ["Triple Crown Hunter", 0, 1, 87e3]].map(([name, from, to, cost]) => ({ name, from, to, cost }) as Buy);
const later = data.days.slice(1).flatMap(({ d, buys }) => buys.map((b) => ({ ...b, d }))).slice(0, 8);
export type Later = (typeof later)[number];

export type Situation = {
  key: string; label: string; made?: string;
  beaten: number; charges: number; hp: number;
  auto: boolean; headline: string; next: string; notes: Note[];
  tries: number; hoursToReset: number;
  /** One game now, and with the list bought. */ p: number; pAfter: number;
  strength: number; strengthAfter: number;
  currency: number; buys: Buy[] | null; left: number;
  /** What the plan saves up for. */ wish: { name: string; to: number; cost: number; missing: number } | null;
  later: Later[]; falls: string; fallen: { d: number; p: number }[];
  hand: Hand; finish: string | null; locked?: boolean;
  jobs: Record<JobKey, { due: boolean; now: string; reason: string; gain?: string; gainNote?: string; button: string; blocked?: string; warn?: string }>;
};

const day = data.days, wish1 = { name: data.wish.name, to: data.wish.to, cost: data.wish.cost, missing: data.wish.missing };
const due: Situation = {
  key: "due", label: "a new day: 3 tries, one buy", made: "clock and pace of the next hours modelled",
  beaten: 13, charges: 4, hp: data.now.hp, auto: true,
  headline: "2 jobs are due: 1 upgrade to buy, 3 daily tries to play",
  next: "Minehead Auto starts now, then looks again at the daily reset",
  notes: [], tries: 3, hoursToReset: 24,
  p: data.now.p, pAfter: data.today.p, strength: data.now.strength, strengthAfter: data.today.strength,
  currency: data.now.currency, buys: data.today.buys, left: data.today.left, wish: wish1, later,
  falls: "as likely as not by tomorrow, 9 in 10 within 6 days", fallen: day.slice(0, 15).map(({ d, fallen }) => ({ d, p: fallen })),
  hand: data.hand, finish: null,
  jobs: {
    buy: { due: true, now: "Buy 1 level: Bettah Numbahs 72 → 73", reason: `the most Strength for its cost. ${num(data.today.left)} Mine Currency stays. Next: Bettah Numbahs 74, ${short(wish1.missing)} short, ${span(wish1.missing / pace)}`, gain: "+1.3% Strength", gainNote: `for ${short(data.today.buys[0]!.cost)}`, button: "buy this list", warn: "cannot be undone" },
    play: { due: true, now: "Play 3 daily tries against Ironhead", reason: `${pct(data.today.p)} a game, ${pct(1 - (1 - data.today.p) ** 3)} today. A win gives its try back, so it goes on to the next Opponent. About 5 minutes of the Game window`, gain: pct(1 - (1 - data.today.p) ** 3), gainNote: "to beat it today", button: "play the tries" },
  },
};
const cur = 53_504, short0 = data.today.buys[0]!.cost - cur;
const quiet: Situation = {
  ...due, key: "quiet", label: "nothing due (the account today)", made: "real: the Save of 2026-12-24, 06:38",
  headline: "nothing is due: no daily try is left", next: "Minehead Auto looks again at the daily reset, in about 21 hours",
  tries: 0, hoursToReset: 20.5, currency: cur, buys: [], left: cur, strengthAfter: data.now.strength, pAfter: data.now.p,
  wish: { name: "Bettah Numbahs", to: 73, cost: data.today.buys[0]!.cost, missing: short0 },
  later: [{ ...data.today.buys[0]!, d: 0 }, ...later].slice(0, 8), falls: "as likely as not in 2 days, 9 in 10 within a week",
  jobs: {
    buy: { due: false, now: "Nothing to buy: saving up for Bettah Numbahs 73", reason: `${short(cur)} of ${short(data.today.buys[0]!.cost)} Mine Currency, ${num(short0)} short, ${span(short0 / pace)} at the pace of the last days`, button: "buy this list", blocked: "the list is empty" },
    play: { due: false, now: "No daily try left", reason: `3 new ones at the reset, in about 21 hours. Then ${pct(data.now.p)} a game`, button: "play the tries", blocked: "no try left" },
  },
};
const HP13 = 2_822_824, b = data.bank;
const bank: Situation = {
  ...due, key: "bank", label: "much currency unspent (before the buys)", made: "real: the Save before the buys of 2026-12-24",
  beaten: 12, charges: 3, hp: HP13, headline: "2 jobs are due: 98 levels to buy, 3 daily tries to play",
  p: b.p0, pAfter: b.p1, strength: b.s0, strengthAfter: b.s1, currency: 6_251_000, buys: BANK, left: 186_000,
  wish: null, later: [],
  falls: "almost surely today", fallen: [{ d: 0, p: 0.999 }, { d: 1, p: 1 }], hand: b.hand,
  jobs: {
    buy: { due: true, now: "Buy 98 levels of 12 upgrades", reason: "6.25M Mine Currency lies unspent. Bought in the order of the most Strength for its cost, one level at a time", gain: "x7.2 Strength", gainNote: "for 6.07M", button: "buy this list", warn: "cannot be undone" },
    play: { due: true, now: "Play 3 daily tries against Maizehead", reason: `${pct(b.p1)} a game once the list is bought, ${pct(b.p0)} before. A win gives its try back`, gain: "over 99%", gainNote: "to beat it today", button: "play the tries", warn: "buys nothing first" },
  },
};
const planning: Situation = {
  ...due, key: "planning", label: "still planning", headline: "3 daily tries to play; the buys are being planned", buys: null, wish: null, later: [], falls: "being worked out", fallen: [],
  jobs: { buy: { due: false, now: "planning…", reason: "a few seconds, up to a minute with much currency. The page shows the Save until then", button: "buy this list", blocked: "planning" }, play: { ...due.jobs.play, reason: `${pct(data.now.p)} a game with the upgrades of the Save`, gain: undefined, gainNote: undefined } },
};
const standing: Situation = {
  ...due, key: "standing", label: "an unfinished game stands", made: "made up", auto: false, tries: 2,
  headline: "an unfinished game stands: no other Script can work", next: "Minehead Auto is off",
  finish: "Ironhead has 1,080,634 HP left, 3 lives are left, Turn 6. It was stopped 12 minutes ago. Nothing runs down in it; a Game restart loses its try",
  jobs: { buy: { ...due.jobs.buy, reason: `waits until the game is finished: ${due.jobs.buy.reason}` }, play: { ...due.jobs.play, now: "Finish the game, then play 2 daily tries", reason: `the standing game first, then ${pct(data.today.p)} a game, ${pct(1 - (1 - data.today.p) ** 2)} with both`, gain: pct(1 - (1 - data.today.p) ** 2) } },
};
const wrong: Situation = {
  ...due, key: "wrong", label: "the rules did not fit", made: "made up",
  headline: "3 daily tries to play; buying is stopped",
  notes: [{ tone: "danger", text: "Buying is stopped: in the last game the Hit on the screen did not fit the rules in 2 Turns (412,300 shown, 366,500 worked out). Perhaps the game was updated. The tries are still played. It buys again once a whole game fits" }],
  jobs: { ...due.jobs, buy: { ...due.jobs.buy, due: false, now: "Stopped: the rules did not fit the last game", reason: "it would buy Bettah Numbahs 73. A buy cannot be undone, so it waits for a game that fits", gain: undefined, gainNote: undefined, blocked: "stopped" } },
};
const unread: Situation = {
  ...due, key: "unread", label: "a number could not be read", made: "made up",
  headline: "3 daily tries are left, and they will not be played", next: "Minehead Auto tries again at the daily reset, in about 9 hours", hoursToReset: 9,
  notes: [{ tone: "warn", text: "The number of Depth Charges could not be read in 3 Runs. Without it no game is started, as it is never guessed. You can still play today's 3 tries yourself: see “play by hand”" }],
  jobs: { ...due.jobs, play: { ...due.jobs.play, due: false, now: "Not played: the Depth Charges could not be read", reason: "3 tries are lost at the reset if nobody plays them" } },
};
const locked: Situation = {
  ...due, key: "locked", label: "Minehead not open yet", made: "made up", locked: true, auto: false, beaten: 0, buys: [], wish: null, later: [], tries: 0,
  headline: "Minehead is not open yet", next: "it opens with Research square 129; Research Auto buys the squares",
};
export const SITUATIONS = [due, quiet, bank, planning, standing, wrong, unread, locked];

export const DOUBLERS = data.doublers;
/** One Depth Charge fewer, and who has what (cut of 3 of 6: #539 saw 4 on the screen where 7 stand without cuts). */
export const CUTS = [{ name: "Superbit 66", has: true }, { name: "Cloud 41", has: true }, { name: "Emporium 45", has: true }, { name: "Legend talent 40", has: false }];
export const CUT = data.cut;
export const PAST = [
  { at: "24 Dec, 05:36", end: "all tries played", before: 1_664_322, after: 7_514_280, spent: 6_205_000, buys: 99, games: [
    { n: 13, name: "Maizehead", won: true, p: 0.96, left: 0, lives: 3 }, { n: 14, name: "Ironhead", won: false, p: 0.12, left: 2_399_322, lives: 0 },
    { n: 14, name: "Ironhead", won: false, p: 0.12, left: 9_769_887, lives: 0 }, { n: 14, name: "Ironhead", won: false, p: 0.12, left: 9_300_000, lives: 0 }] },
];
export const GAMES = data.games;
