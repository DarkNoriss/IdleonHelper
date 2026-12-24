/**
 * What Construction Auto leaves to the player and only names (#472): what
 * would add a Trimmed slot, a Build slot or a Spare place, and a waiting pick
 * of the Yellow Jellyfish. Missing salts are in the Buildings' plan.
 */
import type { AtLeast, ConstructionSave } from "@/types/construction-save";
import {
  ownedBuildSlots,
  type TrimmedSource,
  trimmedSlots,
  trimmedSources,
} from "./buildings";

export type MoreSlots = {
  /** Null when no source is missing as far as the Save shows. */
  trimmedSlots: {
    has: AtLeast;
    missing: TrimmedSource[];
    /** Those the Save cannot tell. */
    unknown: TrimmedSource[];
  } | null;
  /** Null with all of them. The levels are what the account has: how high the
   *  gem shop and the merit go is unknown. */
  buildSlots: {
    has: AtLeast;
    gemShop: number | null;
    merit: number | null;
  } | null;
  sparePlaces: {
    has: AtLeast;
    gemShop: number | null;
    bribe: boolean | null;
    vial: number | null;
  } | null;
};

export const moreSlots = (save: ConstructionSave): MoreSlots => {
  const { bonuses, buildSlots, sparePlaces } = save;
  const missing: TrimmedSource[] = [];
  const unknown: TrimmedSource[] = [];
  for (const [source, { atLeast, exact }] of trimmedSources(save)) {
    if (!exact) {
      unknown.push(source);
    } else if (atLeast === 0) {
      missing.push(source);
    }
  }
  // An owned jewel is no news: that the lab line reaches it is never saved.
  const mayMiss = unknown.some(
    (source) =>
      source !== "sapphireRhinestone" || bonuses.labSapphireRhinestone === null
  );
  const owned = ownedBuildSlots(save);
  const usable = save.sparePlacesUsable;
  const { bribeSparePlaces: bribe } = bonuses;
  return {
    trimmedSlots:
      missing.length > 0 || mayMiss
        ? { has: trimmedSlots(save), missing, unknown }
        : null,
    buildSlots:
      owned.atLeast < buildSlots.length
        ? {
            has: owned,
            gemShop: bonuses.gemBuildSlots,
            merit: bonuses.meritBuildSlots,
          }
        : null,
    sparePlaces:
      usable.atLeast < sparePlaces.length
        ? {
            has: usable,
            gemShop: bonuses.gemSparePlaces,
            bribe: bribe === null ? null : bribe > 0,
            vial: bonuses.vialSparePlaces,
          }
        : null,
  };
};

/** Whether the Yellow Jellyfish has taken in enough for its next pick; null
 *  when the Save does not say.
 *  @see docs/game-data/construction.md#the-yellow-jellyfish */
export const jellyfishPickWaits = ({
  bonuses,
}: Pick<ConstructionSave, "bonuses">): boolean | null => {
  if (bonuses.yellowJellyfish === 0) {
    return false;
  }
  const picks = [
    bonuses.jellyfishBuildRate,
    bonuses.jellyfishExp,
    bonuses.jellyfishFlaggyRate,
    bonuses.jellyfishLumi,
  ];
  if (
    bonuses.yellowJellyfish === null ||
    bonuses.jellyfishProgress === null ||
    picks.includes(null)
  ) {
    return null;
  }
  const made = picks.reduce<number>((sum, pick) => sum + pick!, 0);
  return (
    bonuses.jellyfishProgress > 1e5 * Math.max(3.2, 8 - 0.15 * made) ** made
  );
};
