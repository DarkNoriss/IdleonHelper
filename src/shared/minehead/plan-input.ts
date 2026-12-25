/**
 * What a buy plan is made from by a Save, for the page and Minehead Auto
 * alike, so that both plan the same. Pure and cheap.
 */
import type { DepthChargeCuts, MineheadSave } from "@/types/minehead";
import { squareAt } from "../research/tables";
import type { BuyPlanInput } from "./buy-plan";
import { depthCharges, type MineheadAccount, sushiDiscount } from "./rules";

/** What outside Minehead takes Depth Charges away. */
export const CUT_NAMES: Record<keyof DepthChargeCuts, string> = {
  superBit66: "Super Bit 66",
  cloud41: "Equinox cloud 41",
  emporium45: "Jade Emporium bonus 45",
  legendTalent40: "Legend talent 40",
};

/** What of a Save the measured numbers are kept with. */
export const upgradesOf = ({
  upgradeLevels,
  doubledUpgrades,
  bestHit,
  jellyBosses,
  summereadingLevel,
}: MineheadAccount): MineheadAccount => ({
  upgradeLevels,
  doubledUpgrades,
  bestHit,
  jellyBosses,
  summereadingLevel,
});

export type PlanInput =
  | { kind: "possible"; input: Omit<BuyPlanInput, "currencyPerHour"> }
  /** The Save lacks this for a plan, and nothing is planned on a guess. */
  | { kind: "missing"; what: string[] };

/** What the Save lacks for a plan, in words. */
const missingFor = (
  save: MineheadSave,
  charges: number | null,
  researchLevel: number | null
): string[] => {
  const cuts = Object.entries(CUT_NAMES).flatMap(([cut, name]) =>
    save.depthChargeCuts[cut as keyof DepthChargeCuts] === null ? [name] : []
  );
  const known: [unknown, string][] = [
    [
      charges ?? (cuts.length === 0 ? true : null),
      `the number of Depth Charges: it does not tell whether you have ${cuts.join(" or ")}`,
    ],
    [save.mineCurrency, "your Mine Currency"],
    [researchLevel, "the active character's Research level"],
    [
      save.upgradeLevels.includes(null) ? null : true,
      "the level of every Minehead upgrade",
    ],
    [save.doubledUpgrades, "which Minehead upgrades hold a Minehead Doubler"],
    [save.sushiKinds, "how many kinds of Sushi you found, which lower costs"],
    [save.jellyBosses, "how many Jelly bosses are beaten"],
    [save.summereadingLevel, "the level of the Summereading Shrine"],
    [save.square146, `the level of Grid square ${squareAt(146)}`],
    [save.square166, `the level of Grid square ${squareAt(166)}`],
  ];
  return known.flatMap(([value, words]) => (value === null ? [words] : []));
};

/**
 * @param opponent - The next one by its index; null when it is not known.
 * @param researchLevel - Of the character in play.
 * @param seenCharges - Its Depth Charges as the game showed them; by the Save
 *   when left out.
 */
export const planInputOf = (
  save: MineheadSave,
  opponent: number | null,
  researchLevel: number | null,
  seenCharges: number | null = null
): PlanInput => {
  const missing = missingFor(save, seenCharges, researchLevel);
  const what =
    opponent === null ? ["how many Opponents are beaten", ...missing] : missing;
  return opponent === null || what.length > 0
    ? { kind: "missing", what }
    : {
        kind: "possible",
        input: {
          account: upgradesOf(save),
          outside: {
            depthCharges:
              seenCharges ?? depthCharges(opponent, save.depthChargeCuts),
            square146: save.square146,
            square166: save.square166,
          },
          mineCurrency: save.mineCurrency,
          discount: sushiDiscount(save.sushiKinds),
          researchLevel,
        },
      };
};
