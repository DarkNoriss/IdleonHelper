// What the Alchemy Script keeps while the app runs, one for the app. The
// dashboard's tile and the Alchemy page follow it.

import { setState } from "../../../state-hub";
import { createAlchemyMemory } from "./memory";

export const alchemyMemory = createAlchemyMemory({
  upgradesLeft: (seen) => setState("alchemyParticleUpgrades", seen),
  pricesOff: (off) => setState("alchemyPricesOff", off),
});
