import { openSave, readNumber, readRecord } from "../../parsers/save-values";
import type { SaveSnapshot } from "./save-holder";

/** The game's clock when it wrote a Save, in seconds. */
export const clockOf = ({ save }: Pick<SaveSnapshot, "save">): number | null =>
  readNumber(readRecord(openSave(save)?.root.TimeAway)?.GlobalTime);
