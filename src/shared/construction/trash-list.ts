/** The Surplus Cogs as the page lists them and the Script gets them: what is
 *  trashed is gone, so each goes with all that tells it from another Cog. */
import type { ConstructionSave } from "@/types/construction-save";
import { type ConstructionCogs, EMPTY, type RuleCog } from "./rules";
import { surplusCogs } from "./surplus";

export type ListedCog = Pick<RuleCog, "name" | "own" | "boosts"> & {
  /** The index in `CogO`, of a Spare place. */
  place: number;
};

export const listedCog = (
  place: number,
  { name, own, boosts }: RuleCog
): ListedCog => ({ place, name, own, boosts });

/** In a fixed order, as the list may come by another way than from the page. */
const facts = ({ place, name, own, boosts }: ListedCog) => [
  place,
  name,
  own.buildRate,
  own.constructionExp,
  own.flaggyRate,
  own.boardExp,
  boosts.buildRate,
  boosts.constructionExp,
  boosts.flaggyRate,
  boosts.flags,
];

/** Whether this is the listed Cog, by all it gives. */
export const isListed = (
  listed: ListedCog,
  place: number,
  cog: RuleCog
): boolean =>
  JSON.stringify(facts(listed)) ===
  JSON.stringify(facts(listedCog(place, cog)));

/** The Surplus Cogs without those the plan uses, by their ids. */
export const trashable = (
  save: ConstructionSave,
  account: ConstructionCogs,
  used: readonly number[]
): number[] => {
  const inUse = new Set(used);
  return surplusCogs(save, account).filter((place) => {
    const id = account.layout[place]!;
    return id !== EMPTY && !inUse.has(id);
  });
};
