// The Research page's words for what a glance holds.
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

export const COLUMNS = 20;
const ROWS = 12;

/** A Grid square's place as the game's screen names it: column letter, and row
 *  number from the bottom. */
export const squareAt = (index: number): string =>
  `${String.fromCharCode(65 + (index % COLUMNS))}${ROWS - Math.floor(index / COLUMNS)}`;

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

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const hoursAndMinutes = (seconds: number): string => {
  const minutes = Math.ceil(seconds / MINUTE);
  const hours = Math.floor((minutes * MINUTE) / HOUR);
  const left = minutes % MINUTE;
  return hours === 0 ? `${left} min` : `${hours} h ${left} min`;
};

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

/** Why a gain over 30 days is an estimate, joined for one sentence; "" when
 *  it is not. */
export const unsureText = (
  additiveMeasured: boolean,
  missing: readonly ResearchBonus[]
): string =>
  [
    additiveMeasured
      ? ""
      : "the Additive part of the Research multiplier is not measured yet",
    missing.length > 0
      ? `${count(missing.length, "bonus counts", "bonuses count")} as 0: ${missing.map(bonusName).join(", ")}`
      : "",
  ]
    .filter((reason) => reason !== "")
    .join(", and ");
