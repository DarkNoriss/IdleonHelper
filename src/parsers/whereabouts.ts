import type { KillsLeft, Whereabouts } from "@/types/whereabouts";
import { activeCharacterIndex, characterIndexes } from "./characters";
import { openSave, readArray, readNumber, readRecord } from "./save-values";

/** The option that opens The Oasis. */
const OASIS_OPTION = 266;
const RIFT_QUEST = "Rift_Ripper1";
const TELEPORT_BANE = "Quest105";
/** The buffs of the Tempest's and the Arcanist's forms. */
const FORMS: ReadonlySet<number | null> = new Set([420, 585]);

const readKills = (value: unknown): KillsLeft | null =>
  readArray(value)?.map((portals) =>
    (readArray(portals) ?? []).map((kills) => readNumber(kills) ?? 0)
  ) ?? null;

/**
 * Reads where the active character is and what opens maps to it. null when the
 * Save does not name the character or lacks its `KLA_<c>`.
 * @see docs/game-data/world-map.md
 */
export const parseWhereabouts = (save: unknown): Whereabouts | null => {
  const root = openSave(save)?.root;
  const active = root ? activeCharacterIndex(root) : null;
  if (!root || active === null) {
    return null;
  }
  const killsLeft = readKills(root[`KLA_${active}`]);
  if (killsLeft === null) {
    return null;
  }
  return {
    currentMap: readNumber(root[`CurrentMap_${active}`]),
    killsLeft,
    killsLeftOfAll: characterIndexes(root).flatMap((c) => {
      const kills = c === active ? killsLeft : readKills(root[`KLA_${c}`]);
      return kills === null ? [] : [kills];
    }),
    oasisOpen: readNumber(readArray(root.OptLacc)?.[OASIS_OPTION]) === 1,
    riftOpen:
      readNumber(readRecord(root[`QuestComplete_${active}`])?.[RIFT_QUEST]) ===
      1,
    carriesTeleportBane: (
      readArray(root[`InventoryOrder_${active}`]) ?? []
    ).includes(TELEPORT_BANE),
    isInForm: (readArray(root[`BuffsActive_${active}`]) ?? []).some((buff) =>
      FORMS.has(readNumber(readRecord(buff)?.["0"]))
    ),
  };
};
