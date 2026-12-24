// The Minehead page's words for numbers.
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import { notateNumber } from "@/lib/notateNumber";
import { ASSUMED_SERVER_VALUES } from "@/shared/minehead/rules";
import type { DepthChargeCuts } from "@/types/minehead";
import type { OpponentGlance } from "./glance";

export const UNKNOWN = "unknown";

/** In full up to a billion, as the game's Opponent tab has it. */
export const hpText = ({ hp, hpAssumed }: OpponentGlance): string =>
  `${hpAssumed ? "about " : ""}${hp < 1e9 ? Math.round(hp).toLocaleString("en-US") : notateNumber(hp)} HP`;

export const HP_ASSUMED = `HP counted with an assumed server value (${ASSUMED_SERVER_VALUES.hp}): the game can show a little more or less`;

export const chargesText = (charges: number | null): string =>
  charges === null
    ? "Depth Charges unknown"
    : `${charges} Depth ${charges === 1 ? "Charge" : "Charges"}`;

export const triesText = (left: number | null, aDay: number | null): string => {
  if (left === null) {
    return UNKNOWN;
  }
  return aDay === null ? String(left) : `${left} of ${aDay}`;
};

/** When the day's tries are lost; `msToReset` is null when the Save does not
 *  say. */
export const resetText = (msToReset: number | null): string => {
  if (msToReset === null) {
    return "the Save does not say when the daily reset is";
  }
  return msToReset > 0
    ? `about ${hoursAndMinutes(msToReset / 1000)} to the reset, unused ones are lost`
    : "the daily reset may have passed since this Save";
};

/** What outside Minehead takes Depth Charges away. */
export const CUT_NAMES: Record<keyof DepthChargeCuts, string> = {
  superBit66: "Super Bit 66",
  cloud41: "Equinox cloud 41",
  emporium45: "Jade Emporium bonus 45",
  legendTalent40: "Legend talent 40",
};
