import { readFileSync } from "node:fs";
import path from "node:path";
import { parseMinehead } from "@/parsers/minehead";
import type { BuyPlanInput } from "../buy-plan";
import { depthCharges } from "../rules";

const save = parseMinehead(
  JSON.parse(
    readFileSync(
      path.resolve(
        import.meta.dir,
        "../../../../docs/game-data/sample-save.json"
      ),
      "utf8"
    )
  )
)!;

/** The Sample Save cannot tell Emporium 45. The account has it: only so are
 *  there the 3 Depth Charges that were seen in the game (#539). */
export const SAMPLE_CUTS = { ...save.depthChargeCuts, emporium45: true };

/** The Opponents beaten in the Sample Save. */
export const SAMPLE_BEATEN = save.opponentsBeaten!;

/** Its base damage, as the screen showed it with these levels (#539). */
export const SAMPLE_BASE_DAMAGE = 5870;

/** The buys of the Sample Save, for a character of its usual Research level.
 *  Mine Currency per hour is not in a Save. */
export const SAMPLE: BuyPlanInput = {
  account: save,
  outside: {
    depthCharges: depthCharges(SAMPLE_BEATEN, SAMPLE_CUTS),
    square146: 0,
    square166: 0,
  },
  mineCurrency: save.mineCurrency,
  currencyPerHour: null,
  discount: 50,
  researchLevel: 60,
};
