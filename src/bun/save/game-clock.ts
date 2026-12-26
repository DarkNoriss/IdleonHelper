import { openSave, readNumber, readRecord } from "../../parsers/save-values";
import type { SaveSnapshot } from "./save-holder";

/** The seconds to the next daily reset, by that clock. */
export const secondsToResetOf = ({
  save,
}: Pick<SaveSnapshot, "save">): number | null =>
  readNumber(readRecord(openSave(save)?.root.TimeAway)?.ShopRestock);

/** The game's clock when it wrote a Save, in seconds. */
export const clockOf = ({ save }: Pick<SaveSnapshot, "save">): number | null =>
  readNumber(readRecord(openSave(save)?.root.TimeAway)?.GlobalTime);
