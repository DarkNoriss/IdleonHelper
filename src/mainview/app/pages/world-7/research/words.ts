// The Research page's words for what a glance holds.
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import type { ResearchBonus } from "@/shared/research/rules";
import type { LensKind } from "@/types/research";

export const count = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

const LENS_NAMES: Record<LensKind, [one: string, many: string]> = {
  magnifyingGlass: ["Magnifying Glass", "Magnifying Glasses"],
  opticalMonocle: ["Optical Monocle", "Optical Monocles"],
  kaleidoscope: ["Kaleidoscope", "Kaleidoscopes"],
};

export const lensName = (kind: LensKind | null, n = 1): string =>
  kind === null
    ? n === 1
      ? "Lens of an unknown kind"
      : "Lenses of an unknown kind"
    : LENS_NAMES[kind][n === 1 ? 0 : 1];

/** A change given as a share: 0.297 is "+29.7%". */
export const percentText = (share: number, decimals = 1): string => {
  const percent = Number((share * 100).toFixed(decimals));
  return `${percent < 0 ? "−" : "+"}${Math.abs(percent)}%`;
};

export { COLUMNS, squareAt } from "@/shared/research/tables";

const BONUS_NAMES: Partial<Record<ResearchBonus, string>> = {
  kingDoot: "King Doot",
  companion153Upgraded: "Companion 153 upgraded",
  loreBoss7: "Spelunking lore boss 7",
  banK: "bundle ban_k",
  banM: "bundle ban_m",
};

/** A bonus as docs/game-data/research.md names it: `sushi3` is Sushi 3. */
export const bonusName = (bonus: ResearchBonus): string =>
  BONUS_NAMES[bonus] ??
  bonus.replace(
    /^([a-z])([a-z]*)(\d+)$/,
    (_, first: string, rest: string, number: string) =>
      `${first.toUpperCase()}${rest} ${number}`
  );

/** When the Observation rolls are set anew. The game's clock can run slower
 *  than real time, so the time is only about right. */
export const resetText = (
  secondsToReset: number | null,
  saveAgeMs: number | null
): string => {
  if (secondsToReset === null) {
    return "the Save does not say when new rolls come";
  }
  if (saveAgeMs === null) {
    return `new rolls about ${hoursAndMinutes(secondsToReset)} after this Save`;
  }
  const left = secondsToReset - Math.max(0, saveAgeMs) / 1000;
  return left > 0
    ? `new rolls in about ${hoursAndMinutes(left)}`
    : "the daily reset may have passed since this Save: a newer one shows the new rolls";
};

/** Every plan leaves out what the game adds to the Additive part from outside
 *  the Research grid (ADR 0113), so a gain over days is always an estimate. */
export const ESTIMATE_TEXT =
  "the plan leaves out what other parts of the game add to the Additive part of the Research multiplier";

/** Why a gain over days is an estimate, for one sentence. */
export const unsureText = (missing: readonly ResearchBonus[]): string =>
  `${ESTIMATE_TEXT}${
    missing.length > 0
      ? `, and ${count(missing.length, "bonus counts", "bonuses count")} as 0: ${missing.map(bonusName).join(", ")}`
      : ""
  }`;
