import { gambitPoints } from "./construction-save";
import { openSave, readArray, readNumber } from "./save-values";

/** The daily number in `OptLacc`, and the places of what it is made of. */
const LEFT = 135;
const BORON = 4;
const ACHIEVEMENT = 293;
const ACHIEVEMENT_DONE = -1;

/** The Gambit points of Gambit bonus 13. */
const GAMBIT_13 = 2000 + 50_400 * 1.26 ** 13;

/**
 * The Particle upgrades left today and how many the account has a day. Each is
 * null when the Save does not say; both are 0 without Boron, which opens them.
 *
 * @see docs/game-data/alchemy.md#particle-upgrades
 */
export const parseParticleUpgrades = (
  save: unknown
): { left: number | null; aDay: number | null } => {
  const root = openSave(save)?.root;
  const boron = readNumber(readArray(root?.Atoms)?.[BORON]);
  if (!root || boron === null) {
    return { left: null, aDay: null };
  }
  if (boron < 1) {
    return { left: 0, aDay: 0 };
  }
  const left = readNumber(readArray(root.OptLacc)?.[LEFT]);
  const achievement = readNumber(readArray(root.AchieveReg)?.[ACHIEVEMENT]);
  const doubled = gambitThirteen(gambitPoints(root));
  return {
    left: left === null ? null : Math.max(0, Math.floor(left)),
    aDay:
      achievement === null || doubled === null
        ? null
        : (2 * boron + (achievement === ACHIEVEMENT_DONE ? 10 : 0)) *
          (doubled ? 2 : 1),
  };
};

/** The points lack the account's multiplier, which is 1 or more: enough prove
 *  the bonus and none at all disprove it. null in between. */
const gambitThirteen = (points: number | null): boolean | null =>
  points === null
    ? null
    : points >= GAMBIT_13
      ? true
      : points === 0
        ? false
        : null;
