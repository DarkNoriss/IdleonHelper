// What the Alchemy Script keeps while the app runs, one for the app. The
// dashboard's tile and the Alchemy page follow it.

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { setState } from "../../../state-hub";
import { createCoinDayStore } from "./coin-day";
import { createLastCycleStore } from "./last-cycle";
import { createAlchemyMemory } from "./memory";

export const alchemyMemory = createAlchemyMemory({
  upgradesLeft: (seen) => setState("alchemyParticleUpgrades", seen),
  pricesOff: (off) => setState("alchemyPricesOff", off),
});

/** The coins of the day, in `<userData>/alchemy`. A Game restart leaves them. */
export const coinDay = createCoinDayStore(() =>
  join(Utils.paths.userData, "alchemy", "coins.json")
);

/** What Alchemy Auto did of the Game day, beside them. */
export const lastCycle = createLastCycleStore(() =>
  join(Utils.paths.userData, "alchemy", "last-cycle.json")
);
