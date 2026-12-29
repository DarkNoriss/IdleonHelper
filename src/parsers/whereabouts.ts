import type { KillsLeft, Whereabouts } from "@/types/whereabouts";
import { activeCharacterIndex, characterIndexes } from "./characters";
import { openSave, readArray, readNumber, readRecord } from "./save-values";

/** The options that open Grand Owl Perch and The Oasis. */
const OWL_PERCH_OPTION = 265;
const OASIS_OPTION = 266;
/** Pet Park opens above this class level of the first character. */
const PET_PARK_LEVEL = 16;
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
  const options = readArray(root.OptLacc);
  const option = (index: number) => readNumber(options?.[index]);
  return {
    currentMap: readNumber(root[`CurrentMap_${active}`]),
    killsLeft,
    killsLeftOfAll: characterIndexes(root).flatMap((c) => {
      const kills = c === active ? killsLeft : readKills(root[`KLA_${c}`]);
      return kills === null ? [] : [kills];
    }),
    petParkOpen: (readNumber(readArray(root.Lv0_0)?.[0]) ?? 0) > PET_PARK_LEVEL,
    owlPerchOpen: option(OWL_PERCH_OPTION) === 1,
    oasisOpen: option(OASIS_OPTION) === 1,
    equinoxOpen: (readNumber(readArray(root.Dream)?.[2]) ?? 0) >= 1,
    holeOpen:
      (readNumber(readArray(readArray(root.Holes)?.[1])?.[0]) ?? 0) >= 1,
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
