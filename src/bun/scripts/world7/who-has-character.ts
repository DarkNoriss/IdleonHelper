// Which Auto has the character off its map (ADR 0110, 0115). Research, Minehead
// and the Sushi Station each keep where they took it from. None moves a
// character another one has away: it would take the other's trip map for the
// character's own.
//
// Two of them can keep a record at once. So that they never wait for each
// other, they bring it home in a fixed order: Research with a record of its own
// waits for nobody (runResearchAuto), then Minehead, then the Sushi Station.

import { ALL_JOBS, type MineheadSwitches } from "@/shared/minehead/due";
import type { QueueItem } from "@/types/scripts";
import { getState } from "../../state-hub";
import type { Stranded } from "../_shared/away/go-away";
import { leftCharacter } from "./minehead/app-memory";
import { researchKeepsWayHome, researchLeft } from "./research/app-memory";
import { sushiKeepsWayHome, sushiLeft } from "./sushi-station/app-memory";

const isAway = (left: Stranded | null, character: number): boolean =>
  left?.character === character && left.on.some((map) => map !== left.home);

/** An Auto that left the Queue brings nothing back. */
const queued = (itemId: string | null | undefined): QueueItem | undefined =>
  getState("queue").queue.find((item) => item.itemId === itemId);

const text = (who: string): string =>
  `${who} took the character off its map and brings it back first`;

/** Each says why the others may not move the character now; null when they
 *  may. */
export const researchHasCharacter = (character: number): string | null => {
  const research = getState("researchAuto");
  const left = researchLeft.get();
  return researchKeepsWayHome() ||
    (queued(research?.sessionId) !== undefined &&
      research?.leftFrom != null &&
      (left === null || left.character === character))
    ? text("Research")
    : null;
};

/** With both of its jobs switched off Minehead Auto brings nothing back. */
export const mineheadHasCharacter = (character: number): string | null => {
  const item = isAway(leftCharacter.get(), character)
    ? queued(leftCharacter.itemId())
    : undefined;
  if (item === undefined) {
    return null;
  }
  const { play, buy } = {
    ...ALL_JOBS,
    ...(item.args[1] as Partial<MineheadSwitches> | undefined),
  };
  return play || buy ? text("Minehead") : null;
};

export const sushiHasCharacter = (character: number): string | null =>
  sushiKeepsWayHome() ||
  (isAway(sushiLeft.get(), character) &&
    queued(sushiLeft.itemId()) !== undefined)
    ? text("The Sushi Station")
    : null;

/** Asked only while Research has no record of its own. */
export const awayForResearch = (character: number): string | null =>
  mineheadHasCharacter(character) ?? sushiHasCharacter(character);

export const awayForMinehead = (character: number): string | null =>
  researchHasCharacter(character) ??
  (mineheadHasCharacter(character) === null
    ? sushiHasCharacter(character)
    : null);

export const awayForSushi = (character: number): string | null =>
  researchHasCharacter(character) ?? mineheadHasCharacter(character);
