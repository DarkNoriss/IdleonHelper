import type { ResearchCompanionId } from "@/parsers/companions";

/** Research as the Save has it, on plain data. Which Lenses, Grid shapes and
 *  Observations a level opens is a rule, not a Save field.
 *  @see docs/game-data/research.md */
export type ResearchData = {
  /** 240 Grid squares, 20 a row from the top left. */
  squares: GridSquare[];
  /** 80 places; the game has 43 real Observations, 0 to 42. */
  observations: Observation[];
  /** The Lens slots the game has given a kind. A Lens earned since the
   *  Research screen was last opened is not in it yet. */
  lenses: Lens[];
  /** 20 places. How many the account owns follows from its level. */
  shapes: GridShape[];
  /** Observation rolls left today; null when the Save lacks the number. */
  rollsLeft: number | null;
  /** Failed Observation rolls since the last find. */
  missesInARow: number | null;
  /** The game's clock when it wrote the Save, Unix time in seconds. It can lag
   *  behind real time. */
  gameClock: number | null;
  /** Seconds of the game's clock to the daily reset. */
  secondsToReset: number | null;
  /** The character played last; null when the Save does not name one. */
  activeCharacter: ResearchCharacter | null;
  characters: ResearchCharacter[];
  /** `Quest115` items in the storage chest, two hours of Research each; null
   *  when the Save lacks the chest. */
  hourItemsInChest: number | null;
  /** null without a companion list: unknown, not none. */
  companions: Record<ResearchCompanionId, CompanionBonus> | null;
  /** What the Lenses' rates need of other features, by the rules' names; null
   *  when the Save lacks it. */
  bonuses: Record<ResearchOutsideBonus, number | null>;
};

/** Clouds, the Emporium, the Jelly Operator and the Sushi Station. */
export type ResearchOutsideBonus =
  | "cloud71"
  | "cloud72"
  | "cloud76"
  | "sushi53"
  | "emporium46"
  | "jelly7"
  | "jelly25";

export type GridSquare = {
  level: number;
  /** The Grid shape that boosts it. */
  shape: number | null;
};

export type Observation = {
  found: boolean;
  insightLevel: number;
  /** Insight EXP towards the next level. */
  insightExp: number;
};

export type LensKind = "magnifyingGlass" | "opticalMonocle" | "kaleidoscope";

export type Lens = {
  /** null for a kind the game has added since. */
  kind: LensKind | null;
  /** null when it lies beside every Observation. */
  observation: number | null;
  x: number;
  y: number;
};

export type GridShape = { x: number; y: number; /** Degrees. */ angle: number };

export type ResearchCharacter = {
  /** The character's index, as in `Lv0_<character>`. */
  character: number;
  /** null, as the numbers below, when the Save lacks it. */
  level: number | null;
  /** Research EXP towards the next level. */
  exp: number | null;
  /** Research EXP the level needs, as the game last worked it out. */
  expNeeded: number | null;
};

export type CompanionBonus = {
  /** The bonus it gives now, 0 when it gives none. */
  bonus: number;
  /** An owned copy is upgraded. Some bonuses add a part for this alone. */
  upgraded: boolean;
};
