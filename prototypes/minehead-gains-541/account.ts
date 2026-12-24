// PROTOTYPE (#541): the formulas outside a game (#538) and the account, read from a JSON file that is never committed:
// { levels: number[29], currency, coral, damageRest, chargeCut, discount, perHourOpen, perHourLately, beaten, researchLevel, tries }
import { readFileSync } from "node:fs";
import type { Levels } from "./game";
export type Account = { levels: number[]; currency: number; coral: number; damageRest: number; chargeCut: number; discount: number; perHourOpen: number; perHourLately: number; beaten: number; researchLevel: number; tries: number };
export const readAccount = (): Account => JSON.parse(readFileSync(process.argv[2]!, "utf8"));

export const vars = { hp: 1.01, cost: 1.31 };
export const GROWTH = [1.1, 6, 7.5, 1.15, 1.12, 1.1, 250, 1.1, 8, 1.3, 1e9, 1.3, 35, 1.15, 1.16, 1.4, 6, 35, 1.15, 1e5, 500];
export const CAP = [1e9, 17, 16, 1e9, 1e9, 1e9, 7, 1e9, 16, 1e9, 2, 1e9, 10, 1e9, 250, 50, 20, 10, 1e9, 1, 8];
export const NAME = ["Base Damage I", "Numbahs", "Grid Expansion", "Bettah Numbahs", "Mega Damage I", "Miney Farmey I", "Extra Lives", "Base Damage II", "Golden Tiles", "Big Hit Combos", "Boom Blocker", "Final Round Fury", "Multiplier Madness", "Moar Moar Multi's", "Triple Crown Hunter", "Crown Craze", "Legal Cheating Button", "Awesome Additives", "Always Adding", "Clutch Overtime Block", "Classic Flags"];
export const researchLevel = (i: number): number => 1 + 3 * i + Math.floor(i / 3) + Math.floor(i / 11);
export const cost = (i: number, level: number, a: Account): number =>
  (5 + i + Math.max(0, i - 2) ** 1.3) * 2 ** Math.max(0, i - 4) * vars.cost ** Math.max(0, i - 9) * a.discount * GROWTH[i]! ** level;
export const hp = (i: number): number =>
  (5 + 2 * i + i * i) * 1.8 ** i * 1.85 ** Math.floor(Math.max(0, i - 4) / 3) * 4 ** Math.floor(Math.max(0, i - 5) / 7) * vars.hp ** Math.max(0, i - 9);
export const charges = (i: number, a: Account): number =>
  Math.min(40, Math.max(1, 1 - a.chargeCut + Math.floor(i / 3) + Math.floor(i / 7) + Math.floor(i / 13) + Math.min(1, Math.floor(i / 15)) + Math.floor(i / 17)));
export const baseDamage = (u: Levels, a: Account): number => (1 + u[0]! + 3 * u[7]! + a.coral) * (1 + (5 * u[4]!) / 100) * a.damageRest;
/** Mine Currency an hour, against the account's own levels. */
export const income = (u: Levels, a: Account, perHour: number): number => (perHour * (100 + 10 * u[5]! + a.coral)) / (100 + 10 * a.levels[5]! + a.coral);
