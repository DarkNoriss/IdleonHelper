/**
 * Which characters belong on the Cog board (ADR 0066): every Divine Knight and
 * Royal Guardian. All others make Cogs.
 *
 * @see docs/game-data/construction.md#which-player-cog-is-which-character
 */
import type { ConstructionSave } from "@/types/construction-save";
import type { ConstructionCogs, RuleCog } from "./rules";

/** `CharacterClass_<char>`: Divine Knight, and its Master Class Royal
 *  Guardian. */
const BOARD_CLASSES: ReadonlySet<number> = new Set([12, 16]);

export type CharacterRoles = {
  /** The ids of the Player cogs that belong on the Cog board. */
  board: ReadonlySet<number>;
  /** Of the others, the Construction level each is taken to have; 0 when it is
   *  not known. */
  makers: ReadonlyMap<number, number>;
};

/**
 * Null when a class or a Player cog could not be read, so that nobody is moved
 * on a mistake. With no Divine Knight or Royal Guardian `board` is empty.
 *
 * The Save does not say which Player cog is which character, so this is a
 * guess: the Player cogs with the highest build rate of their own are the ones
 * of these two classes, whose talents raise it. The levels of the others are
 * dealt out in the order of their build rates, from the lowest up: when a
 * character has no Player cog, a level is then rather too low than too high.
 */
export const characterRoles = (
  save: ConstructionSave,
  { cogs }: ConstructionCogs
): CharacterRoles | null => {
  const players = cogs
    .filter((cog): cog is RuleCog => cog?.kind === "player")
    .sort((a, b) => b.own.buildRate - a.own.buildRate);
  if (
    players.some(({ known }) => !known) ||
    save.characters.some((one) => one.class === null)
  ) {
    return null;
  }
  const others = save.characters.filter(
    (one) => !BOARD_CLASSES.has(one.class!)
  );
  const onBoard = save.characters.length - others.length;
  const levels = others.map(({ level }) => level ?? 0).sort((a, b) => a - b);
  return {
    board: new Set(players.slice(0, onBoard).map(({ id }) => id)),
    makers: new Map(
      players
        .slice(onBoard)
        .reverse()
        .map(({ id }, i) => [id, levels[i] ?? 0])
    ),
  };
};
