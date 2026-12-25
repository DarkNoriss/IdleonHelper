import { type Daily, dailyOf } from "@/shared/daily-allowance";
import type { RawJson } from "@/types/raw-json";
import { parseBossFarmer } from "./boss-farmer";
import { parseConstructionDaily } from "./construction-save";
import { parseMinehead } from "./minehead";
import { parseParticleUpgrades } from "./particle-upgrades";
import { openSave, readNumber, readRecord } from "./save-values";
import { parseShakerUses } from "./shaker-uses";

/** What the day still offers by a Save, read from its own few fields only. */
export const parseDaily = (save: RawJson): Daily => {
  const time = readRecord(openSave(save)?.root.TimeAway);
  const gameClock = readNumber(time?.GlobalTime);
  const secondsToReset = readNumber(time?.ShopRestock);
  const minehead = parseMinehead(save);
  const particleUpgrades = parseParticleUpgrades(save);
  return dailyOf({
    savedAt: save.lastUpdated ?? null,
    ...(parseConstructionDaily(save) ?? NO_CONSTRUCTION),
    gemBossKillsLeft: parseBossFarmer(save)?.gemBossKillsRemaining ?? null,
    particleUpgradesLeft: particleUpgrades.left,
    particleUpgradesADay: particleUpgrades.aDay,
    mineheadOpen: minehead?.open ?? null,
    mineheadTriesLeft: minehead?.triesLeft ?? null,
    opponentsBeaten: minehead?.opponentsBeaten ?? null,
    shakerUses: parseShakerUses(save),
    resetAt:
      gameClock === null || secondsToReset === null
        ? null
        : (gameClock + secondsToReset) * 1000,
  });
};

const NO_CONSTRUCTION = {
  jewelCogsTaken: null,
  jewelCogsADay: null,
  ultiCogsWaiting: null,
  smallCogsADay: null,
  freeSparePlaces: null,
};
