/**
 * Which Cogs are Surplus: those Construction Auto may trash (ADR 0062, 0063).
 * What is trashed cannot be had back, so a Cog in doubt stays, and counts for
 * no other.
 */
import type { ConstructionSave } from "@/types/construction-save";
import {
  BOARD_PLACES,
  type ConstructionCogs,
  EMPTY,
  layCogs,
  type RuleCog,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";

/** As many as the Cog board has places. */
const KEEP_BEST = BOARD_PLACES;
/** As many as the two Side columns have places, of each kind. */
const KEEP_SMALL = 24;
/** How many better ones of its shape must stay for a Cog with a boost. */
const KEEP_BOOSTED_LINE = 8;
const KEEP_BOOSTED = 4;

/** A Cog's own build or Flaggy rate is too small to matter below this share of
 *  what the board gives: 96 of them, boosted 30 times over, are 0.3% of it. */
const MATTERS_FROM = 1e-6;

/** Only these go, and only these count against another. Characters, Yin and
 *  Yang Cogs cannot be trashed, and none of them can take the place of just
 *  any Cog: an Excogia square moves as a whole. */
const ORDINARY: ReadonlySet<RuleCog["kind"]> = new Set([
  "nooby",
  "decent",
  "superb",
  "ulti",
  "jewel",
  "small",
]);

/** The parts of a Cog that count in the comparison. */
type Worth = { cog: RuleCog; own: number[]; boosts: number[] };

/** The places of all Surplus Cogs as the Cogs lie in the Save, from the first
 *  Spare place on. */
export const surplusCogs = (
  save: ConstructionSave,
  account: ConstructionCogs
): number[] => {
  const worthOf = worthOn(save, account);
  const staying = new Map<number, Worth>();
  for (const [place, id] of account.layout.entries()) {
    const cog = id === EMPTY ? null : account.cogs[id];
    if (cog?.known && ORDINARY.has(cog.kind)) {
      staying.set(place, worthOf(cog));
    }
  }

  // One after the other: each that goes leaves enough better ones among those
  // still there. If one of these goes later, those better than it are better
  // than the first one too, so enough stay for both.
  const surplus: number[] = [];
  for (let place = SIDE_FROM - 1; place >= SPARE_FROM; place--) {
    const worth = staying.get(place);
    if (worth) {
      staying.delete(place);
      if (isSurplus(worth, [...staying.values()])) {
        surplus.push(place);
      } else {
        staying.set(place, worth);
      }
    }
  }
  return surplus.reverse();
};

const isSurplus = (worth: Worth, others: Worth[]): boolean => {
  const { small, shape } = worth.cog;
  if (small) {
    const better = others.filter(
      ({ cog }) =>
        cog.small?.rate === small.rate && cog.small.percent >= small.percent
    );
    return better.length >= KEEP_SMALL;
  }
  const better = others.filter(
    ({ cog, own }) => !cog.small && atLeast(own, worth.own)
  );
  if (better.length < KEEP_BEST) {
    return false;
  }
  if (!worth.boosts.some((boost) => boost > 0)) {
    return true;
  }
  const sameShape = others.filter(
    ({ cog, boosts }) => cog.shape === shape && atLeast(boosts, worth.boosts)
  );
  const keep =
    shape === "row" || shape === "column" ? KEEP_BOOSTED_LINE : KEEP_BOOSTED;
  return sameShape.length >= keep;
};

const atLeast = (one: number[], other: number[]): boolean =>
  other.every((value, i) => one[i]! >= value);

/** 0 for what is too small to matter on this account. */
const mattering = (value: number, rate: number): number =>
  value < MATTERS_FROM * rate ? 0 : value;

const worthOn = (save: ConstructionSave, account: ConstructionCogs) => {
  const rates = layCogs(account).rates();
  // The boost on Flags reaches no Side column.
  const flagsOnBoard = save.board.some(({ open }) => open !== true);
  return (cog: RuleCog): Worth => ({
    cog,
    own: [
      mattering(cog.own.buildRate, rates.buildRate),
      mattering(cog.own.flaggyRate * account.flaggyUpgrade, rates.flaggyRate),
      cog.own.boardExp,
    ],
    boosts:
      cog.shape === "none"
        ? []
        : [
            cog.boosts.buildRate,
            cog.boosts.constructionExp,
            cog.boosts.flaggyRate,
            flagsOnBoard ? cog.boosts.flags : 0,
          ],
  });
};
