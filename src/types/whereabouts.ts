/** Where the active character is and which maps it can be sent to, as the
 *  Save has it. Whether a map can be reached is a rule, not a Save field.
 *  @see docs/game-data/world-map.md */
export type Whereabouts = {
  /** The map the active character is on; null when the Save lacks it. */
  currentMap: number | null;
  /** Its kills still needed for a portal, by map and portal number. */
  killsLeft: KillsLeft;
  /** The same of every character, the active one too: some portals open only
   *  once enough characters have passed. */
  killsLeftOfAll: readonly KillsLeft[];
  /** The Oasis (map 73) and The Rift (map 166) are open by other means. */
  oasisOpen: boolean;
  riftOpen: boolean;
  /** It carries `Quest105`: a teleport destroys that item and kills it. */
  carriesTeleportBane: boolean;
  /** The Tempest's or the Arcanist's form is on: other rules open maps. */
  isInForm: boolean;
};

export type KillsLeft = readonly (readonly number[])[];
