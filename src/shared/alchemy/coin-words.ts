/** What Pay 2 Win raises, as the player reads it on the page and in the log. */
import { CAULDRON_ORDER } from "../../types/alchemy";
import { CAULDRON_NAMES } from "./bubble-labels";
import type { PayToWinPlan, PayToWinUpgrade } from "./pay-to-win";
import { shownAmount } from "./shown-amount";

const KINDS = {
  cauldron: { speed: "Speed", newBubble: "New Bubble", boostReq: "Boost Req" },
  liquid: { regen: "Regen", capacity: "Capacity" },
  vials: { attempts: "Vial Attempts", rng: "Vial RNG" },
  player: { speed: "Player Speed", exp: "Player EXP" },
} as const;

/** One name for each upgrade. */
export const upgradeName = (upgrade: PayToWinUpgrade): string => {
  switch (upgrade.group) {
    case "cauldron":
      return `${CAULDRON_NAMES[CAULDRON_ORDER[upgrade.cauldron]!]} ${KINDS.cauldron[upgrade.kind]}`;
    case "liquid":
      return `${KINDS.liquid[upgrade.kind]} of liquid ${upgrade.liquid + 1}`;
    case "vials":
      return KINDS.vials[upgrade.kind];
    case "player":
      return KINDS.player[upgrade.kind];
    default:
      return upgrade satisfies never;
  }
};

/** Why nothing is bought; "overDailyShare" is said with its numbers. */
export const COINS_BECAUSE: Record<
  Exclude<NonNullable<PayToWinPlan["because"]>, "overDailyShare">,
  string
> = {
  allHighest: "every level is at its highest",
  levelsUnread: "the Save does not say all the levels",
  coinsUnread: "the Save does not say the coins held",
};

/** Why no Pay 2 Win level comes next. */
export const whyNoLevel = (
  { because, nextPrice }: PayToWinPlan,
  coinShare: number
): string =>
  because !== null && because !== "overDailyShare"
    ? COINS_BECAUSE[because]
    : nextPrice === null
      ? COINS_BECAUSE.allHighest
      : `the next level costs ${shownAmount(nextPrice)} coins, more than is left of the ${coinShare}% a day or than is held`;
