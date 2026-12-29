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
  /** Maps that something else than a portal opens: Pet Park (41), Grand Owl
   *  Perch (42), The Oasis (73), Equinox Valley (120), The Rift (166) and The
   *  Hole (216). */
  petParkOpen: boolean;
  owlPerchOpen: boolean;
  oasisOpen: boolean;
  equinoxOpen: boolean;
  riftOpen: boolean;
  holeOpen: boolean;
  /** It carries `Quest105`: a teleport destroys that item and kills it. */
  carriesTeleportBane: boolean;
  /** The Tempest's or the Arcanist's form is on: other rules open maps. */
  isInForm: boolean;
};

export type KillsLeft = readonly (readonly number[])[];
