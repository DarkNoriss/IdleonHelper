// What the buys left in the game and a Save may not show yet, kept while the
// app runs (#420): the Grid squares bought, and the Research Points that
// bonuses the app does not read give.

import { owned, type ResearchAccount } from "../../../../shared/research/rules";
import type {
  ResearchBuy,
  ResearchHiddenPoints,
} from "../../../../types/scripts";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";

type State = {
  character: number;
  /** The level of each square bought, and when. */
  bought: ReadonlyMap<number, { level: number; at: number }>;
  /** When UPGRADE was clicked last and nothing said what it did. */
  unsureAt: number | null;
};

export const createBuyMemory = (
  publish: (hidden: ResearchHiddenPoints) => void = () => {}
) => {
  let state: State | null = null;
  /** By character, each kept when another one plays (#757). */
  const hiddenPoints = new Map<number, number>();
  const own = (character: number): State =>
    state?.character === character
      ? state
      : { character, bought: new Map(), unsureAt: null };

  const lastBuyAt = (): number =>
    Math.max(0, ...[...(state?.bought.values() ?? [])].map(({ at }) => at));

  return {
    /** When UPGRADE was clicked last; 0 for never. */
    sentAt: (): number => Math.max(lastBuyAt(), state?.unsureAt ?? 0),
    /** A Run begins: what an earlier one bought is for a newer Save to say. */
    newRun: (): void => {
      const last = lastBuyAt();
      state = state && {
        ...state,
        unsureAt:
          last > 0 ? Math.max(last, state.unsureAt ?? 0) : state.unsureAt,
      };
    },
    /** After a Game restart (#457): the buys may be lost. The hidden points are
     *  read on screen again before a buy. */
    forgetGame: (): void => {
      state = state && { ...state, bought: new Map(), unsureAt: null };
    },
    bought: (
      character: number,
      { square, level }: ResearchBuy,
      now: number
    ): void => {
      const before = own(character);
      state = {
        ...before,
        bought: new Map(before.bought).set(square, { level, at: now }),
      };
    },
    /** What a click on UPGRADE did is not known: only a later Save tells. */
    lostSight: (character: number, now: number): void => {
      state = { ...own(character), unsureAt: now };
    },
    /** The screen said what the last click did. */
    sawAll: (character: number): void => {
      state = { ...own(character), unsureAt: null };
    },
    /** The account with the levels a Save built at `builtAt` cannot show. */
    withBought: (
      character: number,
      account: ResearchAccount,
      builtAt: number
    ): ResearchAccount => {
      const { bought } = own(character);
      const unseen = [...bought].filter(
        ([square, { level, at }]) =>
          builtAt <= at + SAVE_TRAVEL_MS &&
          level > (account.squares[square]?.level ?? 0)
      );
      if (unseen.length === 0) {
        return account;
      }
      const levels = new Map(unseen);
      return {
        ...account,
        squares: account.squares.map((square, i) => {
          const level = levels.get(i)?.level;
          return level === undefined ? square : { ...square, level };
        }),
      };
    },
    isSure: (character: number, builtAt: number): boolean => {
      const { unsureAt } = own(character);
      return unsureAt === null || builtAt > unsureAt + SAVE_TRAVEL_MS;
    },
    /** The first time a Save can show the last click on UPGRADE. */
    shownFrom: (character: number): number => {
      const { unsureAt } = own(character);
      return unsureAt === null ? 0 : unsureAt + SAVE_TRAVEL_MS;
    },
    /** Points the formula lacks; null until the screen showed how many. */
    hidden: (character: number): number | null =>
      hiddenPoints.get(character) ?? null,
    /** The points on screen, with the account as it is there. */
    sawPoints: (
      character: number,
      account: ResearchAccount,
      points: number
    ): void => {
      const hidden = Math.max(0, points - owned(account).value.pointsLeft);
      hiddenPoints.set(character, hidden);
      publish({ character, points: hidden });
    },
  };
};

export type BuyMemory = ReturnType<typeof createBuyMemory>;
