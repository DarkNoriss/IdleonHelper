// The Research account of a Save, for the rules: the page, the Script and the
// planning workers all start from this one.
import type { ResearchData } from "@/types/research";
import type { ResearchBonuses, SavedAccount } from "./rules";

/** What the Save gives the rules so far; they name the rest as missing. */
const bonusesOf = ({ companions, bonuses }: ResearchData): ResearchBonuses =>
  companions === null
    ? bonuses
    : {
        ...bonuses,
        kingDoot: companions[0].bonus,
        companion54: companions[54].bonus,
        companion55: companions[55].bonus,
        companion153: companions[153].bonus,
        companion153Upgraded: companions[153].upgraded ? 1 : 0,
      };

/** null when the active character's Research level is not known. */
export const savedAccountOf = (research: ResearchData): SavedAccount | null => {
  const { activeCharacter, observations, squares, lenses, gameClock } =
    research;
  const level = activeCharacter?.level ?? null;
  return activeCharacter === null || level === null
    ? null
    : {
        character: activeCharacter.character,
        clock: gameClock,
        account: {
          level,
          exp: activeCharacter.exp ?? 0,
          squares,
          observations,
          lenses,
          bonuses: bonusesOf(research),
          conditions: research.conditions,
        },
      };
};
