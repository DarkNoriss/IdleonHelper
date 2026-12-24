import {
  type BuildingsPlan,
  missingSaltsOf,
} from "@/shared/construction/buildings";
import type { RawJson } from "@/types/raw-json";
import { parseConstructionPayments } from "./construction-save";

export type MissingSalt = BuildingsPlan["missingSalts"][number] & {
  there: number;
};

/** The salts that a Building level waits for by a Save, as the Construction
 *  page names them, read from their own few fields only. Without a salt whose
 *  amount the Save does not hold: that one may be there. */
export const parseMissingSalts = (save: RawJson): MissingSalt[] => {
  const payments = parseConstructionPayments(save);
  return payments === null
    ? []
    : missingSaltsOf(payments).filter(
        (salt): salt is MissingSalt => salt.there !== null
      );
};
