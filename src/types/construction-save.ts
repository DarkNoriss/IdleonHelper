/** Construction as the Save has it, on plain data. What a number leads to
 *  (rates, prices, highest levels) is a rule, not a Save field. A field that
 *  the Save lacks or that cannot be read is null: unknown, never 0.
 *  @see docs/game-data/construction.md */
export type ConstructionSave = {
  /** Whether the Codex opens Construction for the character played last. */
  open: boolean | null;
  /** Whether Small cogs come daily and the Side columns are there. */
  sideColumnsOpen: boolean | null;
  /** 96 places, 12 a row from the top left. */
  board: CogSlot[];
  /** 24 places: the left Side column from the top, then the right one. */
  sideColumns: CogSlot[];
  /** Nooby, Decent, Superb, Ulti. */
  makers: CogMaker[];
  /** 120 places, 8 pages of 15; the account can use the first few. */
  sparePlaces: CogPlace[];
  sparePlacesUsable: AtLeast;
  /** The Cog slot each of the 4 Flags stands on (`CogSlot.slot`): "none" when it
   *  is not placed. */
  flags: (number | "none" | null)[];
  /** 27, in the game's own order. */
  buildings: Building[];
  /** The Building in each of the 8 Build slots, by its index. */
  buildSlots: (number | "empty" | null)[];
  /** How many of the 8 Build slots the account has. */
  buildSlotsOwned: number | null;
  daily: ConstructionDaily;
  /** Every character, by the index in `Lv0_<character>`. The Save does not say
   *  which one a Player cog's name belongs to. */
  characters: {
    character: number;
    level: number | null;
    /** The game's number of its class. */
    class: number | null;
  }[];
  /** Refinery salts 1 to 6 in the storage chest and the inventory of the
   *  character played last, which is what a Building's level is paid from. */
  salts: (number | null)[];
  bonuses: Record<ConstructionBonus, number | null>;
};

/** A count the Save proves only in part. */
export type AtLeast = { atLeast: number; exact: boolean };

/** One place of `CogO`. */
export type CogPlace = {
  /** The index in `CogO` and `CogM`. */
  place: number;
  /** "empty" for a free place. */
  cog: Cog | "empty" | null;
};

export type CogSlot = CogPlace & {
  /** The index in `FlagU` and `FlagP`. For a Side column it is not `place`. */
  slot: number;
  open: boolean | null;
  /** What Flags have put in a locked Cog slot; null when it is open. */
  filled: number | null;
};

export type CogMaker = {
  progress: number | null;
  /** Cogs that can be collected now. */
  waiting: number | null;
  /** Three, for the characters that make its Cogs. */
  places: CogPlace[];
};

export type CogKind =
  | "nooby"
  | "decent"
  | "superb"
  | "ulti"
  | "jewel"
  | "yin"
  | "yang"
  /** One the game has added since. */
  | "unknown";

export type Cog = PlayerCog | SmallCog | OtherCog;

type StoredCog = {
  /** The game's own name for it. */
  name: string;
  /** null when the Save lacks the Cog's numbers. */
  numbers: CogNumbers | null;
};

export type PlayerCog = StoredCog & {
  kind: "player";
  character: string;
  /** Its numbers are finished products: build and Flaggy rate hold the Small
   *  cogs, and `constructionExp` also the boosts of its neighbours and the
   *  board's EXP percent, as at the game's last refresh. */
  alreadyBoosted: true;
};

export type OtherCog = StoredCog & { kind: CogKind; alreadyBoosted: false };

export type SmallCog = {
  name: string;
  kind: "small";
  rate: "flaggyRate" | "buildRate" | "constructionExp";
  /** The number in its name; the game shows it as tier `level + 1`. */
  level: number;
};

/** A Cog's entry in `CogM`; what the entry leaves out is 0. */
export type CogNumbers = {
  /** An hour. */
  buildRate: number | null;
  /** An hour. Player cogs only. */
  constructionExp: number | null;
  /** An hour. */
  flaggyRate: number | null;
  /** Percent added to every Player cog's EXP. */
  boardExp: number | null;
  /** The boosts are percent, for the Cogs, or Flags, in its `shape`. */
  boostBuildRate: number | null;
  boostExp: number | null;
  boostFlaggyRate: number | null;
  boostFlags: number | null;
  /** The game's name of the places it boosts; "none" without one. */
  shape: CogShape | "none" | null;
};

export type CogShape =
  | "adjacent"
  | "diagonal"
  | "left"
  | "right"
  | "up"
  | "down"
  | "row"
  | "column"
  | "corners"
  | "around"
  | "everything";

export type Building = {
  /** The index in the game's own order. */
  building: number;
  level: number | null;
  /** Build rate times hours gathered for the next level. Not capped. */
  progress: number | null;
  /** The next level is built and waits for its salts. */
  unpaid: boolean | null;
};

export type ConstructionDaily = {
  /** Jewel Cogs collected since the last daily reset the game did. */
  jewelCogsTaken: number | null;
  jewelCogsADay: number | null;
  smallCogsADay: number | null;
  /** The game's clock when it wrote the Save, Unix time in seconds. */
  gameClock: number | null;
  /** Seconds of the game's clock to the daily reset. */
  secondsToReset: number | null;
};

/** What the rules need from other features: levels, or 1 and 0 for owned and
 *  not. */
export type ConstructionBonus =
  /** Gem shop: more Spare places, Build slots, Flaggy rate. */
  | "gemSparePlaces"
  | "gemBuildSlots"
  | "gemFlaggyRate"
  /** A World 3 merit: Build slots. */
  | "meritBuildSlots"
  | "bribeSparePlaces"
  | "vialSparePlaces"
  /** Atoms 5 and 6: the towers' highest level, Trimmed slots. */
  | "atomCarbon"
  | "atomNitrogen"
  /** Legend talents 18 and 33: Jewel Cogs a day, Trimmed slots. */
  | "legendCogLover"
  | "legendInevitableBuilder"
  | "superBitJewelCogs"
  /** Event Shop 14 and 39: a Trimmed slot, Small cogs a day. */
  | "eventTrimmedSlot"
  | "eventSmallCogs"
  /** Gambit points before the account's multiplier, so at least this many. */
  | "gambitPoints"
  /** Opponents beaten in Minehead; more than 18 give a Trimmed slot. */
  | "mineheadBeaten"
  /** Lab jewel 3 is owned. Whether the lab line reaches it is not saved. */
  | "labSapphireRhinestone"
  /** Sushi Station bonuses 40 and 58: a Small cog a day, the shrines' cap. */
  | "sushiSmallCogs"
  | "sushiShrineCap"
  | "riftProgress"
  /** Shrines, from the first, whose cap Dancing Coral raises. */
  | "dancingCoral"
  /** Menagerie boost 5: the shrines' cap. */
  | "menagerieShrineCap"
  /** Menagerie unlocks 12 and 21. */
  | "yellowJellyfish"
  | "menagerieSmallCogTier"
  /** What the Yellow Jellyfish has taken in, and the picks made. */
  | "jellyfishProgress"
  | "jellyfishBuildRate"
  | "jellyfishExp"
  | "jellyfishFlaggyRate"
  | "jellyfishLumi";
