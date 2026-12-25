// Top-level shape of the persisted cloudsave envelope, the parsed game-state
// document, and the companion document. This is the single source of truth
// for raw save data across the renderer + parsers.
//
// What each key holds lives in the Game-data docs (`docs/game-data/`, key
// index in its README). A key that has a doc keeps a one-line JSDoc, its
// `Used by:` line and `@see docs/game-data/<feature>.md`; its index map is in
// the doc only, not restated here. Keys of features without a doc keep their
// index notes below until a doc maps them.
//
// Adding a new save key for a new feature?
//   1. Add the field to `IdleonRawData` (or `CompanionRawData` if it lives in
//      the companion doc).
//   2. Write JSDoc that says what the data is and a `Used by:` line listing
//      the parsers/scripts that consume it. Map its indices in the feature's
//      Game-data doc and its key-index row (see CLAUDE.md, "Game data").
//   3. The catch-all `[key: string]: unknown` index signature lets you access
//      any not-yet-typed key — but typed fields give autocomplete and catch
//      typos at compile time, so prefer adding the field properly.

/**
 * Top-level envelope persisted to zustand (`raw-json` store) and serialized to
 * `localStorage`. Mirrors the standard cloudsave export shape so future
 * features (guild, tournament, etc.) have a stable place to attach data
 * without re-shaping the store.
 *
 * - `data`      — `_data/{uid}` Firestore doc (the actual game state).
 * - `companion` — `_comp/{uid}` Firestore doc (companion list / pet state).
 *                 Lives in a separate Firestore collection because Idleon
 *                 writes companion data to a sibling document.
 * Other siblings stay null until per-feature subscriptions are added.
 */
export type RawJson = {
  data: IdleonRawData;
  charNames?: string[] | null;
  companion?: CompanionRawData | null;
  guildData?: unknown | null;
  tournament?: unknown | null;
  serverVars?: unknown | null;
  accountCreateTime?: number | null;
  lastUpdated?: number | null;
  extraData?: unknown | null;
};

/**
 * Sparse-array shape Firebase emits for some "array-like" save fields:
 * `{ "0": v, "1": v, ..., "length": N }`. Read with `Object.values` or by
 * numeric-string index, NOT with `Array.isArray` (returns false).
 */
export type SparseArray = Record<string, number> & { length: number };

/**
 * Game-state document at Firebase `_data/{uid}`. Top-level keys are flat —
 * Idleon writes its internal short keys (`Sushi`, `OptLacc`, `Atoms`, ...)
 * directly, no nesting under a `game` field.
 *
 * Many fields are JSON-encoded strings — call `parseArrayValue`
 * (`src/parsers/sushi-station.ts`) or equivalent before reading. Per-character
 * fields use `_N` suffix where N is the character index 0..9.
 *
 * Only fields actively consumed by our parsers are listed below. The catch-all
 * index signature lets exploratory code access any other key as `unknown`.
 * When you wire a new key into a parser, lift it from the catch-all to a
 * proper field with JSDoc.
 */
export type IdleonRawData = {
  // ── Sushi-station external bonus inputs ─────────────────────────────────
  // Each of these contributes a multiplier to the sushi-station currency-multi
  // (bucks/hr) calculation. Read via the helpers in
  // `src/parsers/sushi-station.ts:readArcade67` etc.

  /** Arcade upgrade levels. `ArcadeUpg[N]` = level of arcade upgrade N.
   *  `arcadeShop[67]` is the "Sushi_Bucks" effect (decay growth, x1=25, x2=100,
   *  doubled past level 100, doubled again with companion 27).
   *
   * Used by: sushi-station, `parseAlchemy` (54).
   * @see docs/game-data/alchemy.md#the-multiplier-of-prisma-bubbles */
  ArcadeUpg?: string | number[];
  /** Arcane / Tesseract (Elemental Sorcerer) upgrade levels — number array.
   *  Note: the save key is `Arcane`, NOT `Tess`.
   *
   * Used by: `parseTesseract`, `parseAlchemy` (45).
   * @see docs/game-data/alchemy.md#the-multiplier-of-prisma-bubbles */
  Arcane?: number[];

  /** Achievements by number, a JSON-encoded list; -1 when done.
   *
   * Used by: `parseParticleUpgrades`, `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  AchieveReg?: string;

  /** Atom upgrade levels. `Atoms[N]` = level of atom N.
   *  `atomsInfo[14]` is "Phosphorus - Sushi Bucks Generator" (baseBonus 1, so
   *  bonus % = level). Atoms 5 and 6 (Construction):
   *
   * Used by: `parseConstructionSave`, `parseParticleUpgrades`, `parseAlchemy`,
   * sushi-station.
   * @see docs/game-data/alchemy.md
   * @see docs/game-data/construction.md#fields-of-other-features */
  Atoms?: number[];

  /** In-app-purchase bundle ownership — plain object with `bon_*` keys
   *  (e.g. `{ bon_v: 1 }` = Bundle V owned). Used by sushi-station / grimoire
   *  / tesseract / compass to apply Bundle bonuses. */
  BundlesReceived?: string | Record<string, unknown>;

  // ── Construction / world-3 ──────────────────────────────────────────────
  /** The numbers of the Cogs, by place, a JSON-encoded object.
   *
   * Used by: `parseConstructionSave`.
   * @see docs/game-data/construction.md */
  CogM?: string;
  /** The Cog in every place, a JSON-encoded list of names. Player cogs hold the
   *  characters' names.
   *
   * Used by: `parseConstructionSave`.
   * @see docs/game-data/construction.md */
  CogO?: string;
  /** Where the Flags stand, a JSON-encoded list.
   *
   * Used by: `parseConstructionSave`.
   * @see docs/game-data/construction.md */
  FlagP?: string;
  /** Whether each Cog slot is open, or how far it is filled, a JSON-encoded list.
   *
   * Used by: `parseConstructionSave`.
   * @see docs/game-data/construction.md */
  FlagU?: string;
  /** The Buildings, the Build slots and the progress of new Cogs, a JSON-encoded
   *  list.
   *
   * Used by: `parseConstructionSave`, `parseMinehead`.
   * @see docs/game-data/construction.md */
  Tower?: string;
  /** World 3 merits and those of the other worlds, a JSON-encoded list of lists.
   *
   * Used by: `parseConstructionSave`.
   * @see docs/game-data/construction.md#fields-of-other-features */
  TaskZZ2?: string;
  /** Bribes, 1 when bought.
   *
   * Used by: `parseConstructionSave`.
   * @see docs/game-data/construction.md#fields-of-other-features */
  BribeStatus?: number[];
  /** Alchemy: `[0..3]` the Bubble levels, `[4]` the Vial levels, `[5]`
   *  the brewing progress, `[6]` the liquids.
   *
   * Used by: `parseAlchemy`, `parseConstructionSave`.
   * @see docs/game-data/alchemy.md */
  CauldronInfo?: unknown[];
  /** Alchemy: the levels of the four Boosts of each cauldron, then of each
   *  liquid.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  CauldUpgLVs?: number[];
  /** Alchemy: the progress of the same upgrades towards their next level.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  CauldUpgXPs?: number[];
  /** Alchemy: the post of each character, by its number.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md#who-works-where */
  CauldronJobs1?: number[];
  /** Equinox upgrade levels; `[5]` is for liquid over its cap.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  Dream?: number[];
  /** Alchemy: Pay 2 Win levels, Sigils and Vial attempts, a JSON-encoded list
   *  of lists.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  CauldronP2W?: string;
  /** Divinity; `[39]` is the particles owned.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  Divinity?: number[];
  /** Farming upgrades; `[68]` raises Prisma bubbles.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md#the-multiplier-of-prisma-bubbles */
  FarmUpg?: number[];
  /** The upgrade vault; `[42]` raises Vials, `[38]` the liquids.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  UpgVault?: number[];
  /** The items the storage has counted as a stack of 10 million.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md#what-the-game-has-not-counted-yet */
  GreenStacks?: string[];
  /** The Caverns, a JSON-encoded list of lists; `[11]` holds the Gambit times.
   *
   * Used by: `parseConstructionSave`, `parseParticleUpgrades`.
   * @see docs/game-data/alchemy.md
   * @see docs/game-data/construction.md#fields-of-other-features */
  Holes?: string;
  /** The Lab, a JSON-encoded list of lists; `[14]` says which jewels are owned,
   *  `[0]` where the characters stand.
   *
   * Used by: `parseConstructionSave`, `parseAlchemy`.
   * @see docs/game-data/alchemy.md#lab-bonuses
   * @see docs/game-data/construction.md#fields-of-other-features */
  Lab?: string;
  /** Rift progress, first of the list.
   *
   * Used by: `parseConstructionSave`, `readSquareConditions`, `parseAlchemy`.
   * @see docs/game-data/construction.md#fields-of-other-features */
  Rift?: unknown[];

  // ── Class-specific upgrade trees ────────────────────────────────────────
  /** Compass (Voidwalker) state — JSON-encoded. Used by `parseCompass`
   *  (`src/parsers/compass.ts`) for the compass upgrade optimizer. */
  Compass?: string | unknown[];
  /** Gaming (sprout / superbits) state — mixed-type array, JSON-encoded.
   *  `Gaming[12]` is the superbit-unlock string (concatenated letter markers,
   *  see `NUMBER_TO_LETTER`). Superbit 67 (`筒`) adds +100% to the
   *  sushi-station surcharge sum; 33 gives Jewel Cogs (Construction);
   *  66 (`答`) cuts Depth Charges (Minehead).
   *
   * @see docs/game-data/construction.md#fields-of-other-features
   * @see docs/game-data/minehead.md#what-cuts-depth-charges */
  Gaming?: (number | string)[] | string;
  /** Gem shop purchases, a JSON-encoded list of counts.
   *
   * Used by: `parseConstructionSave`, `parseAlchemy`.
   * @see docs/game-data/alchemy.md
   * @see docs/game-data/construction.md#fields-of-other-features */
  GemItemsPurchased?: string;
  /** Grimoire (Death Bringer) upgrade levels — number array, indexed by
   *  grimoire upgrade id. Used by `parseGrimoire`. */
  Grimoire?: number[];

  // ── Account-wide options & purchases ────────────────────────────────────
  /** Account options — flat array, indexed by integer slot. Each slot has its
   *  own meaning; we treat it as a generic bag and document the indices we
   *  read here.
   *
   * Indices currently read:
   * - `[62]`, `[135]`, `[383]`, `[384]`, `[453]` Alchemy: Bargain Tags,
   *   Particle upgrades left, prisma fragments, Prisma bubbles, Meritocracy.
   * - `[311]` event-shop unlock string (concat of letter markers; see
   *   `NUMBER_TO_LETTER` in `src/parsers/sushi-station.ts`). Used by
   *   sushi-station for the event-shop sushi-bucks bonus.
   * - `[330..332]` grimoire bone counts.
   * - `[334..336]` grimoire kill counts.
   * - `[358..362]` compass dust counts; `[363]` total dusts collected.
   * - `[388..393]` tesseract tachyons.
   * - `[414]` Jewel Cogs collected since the daily reset (Construction).
   * - `[514]` failed Observation rolls in a row (Research).
   * - `[594]` button total presses (used by sushi-station for button bonus 2).
   * - `[606]` comma list of companion ids a pet bonus token turns on (used by
   *   `companionBonus`).
   * - daily-discount-uses + first-3MC-redux indices for grimoire / tesseract /
   *   compass cost calc.
   *
   * Used by: every domain parser (sushi / grimoire / tesseract / compass /
   * boss-farmer), `parseParticleUpgrades`, `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  OptLacc?: number[];

  /** The storage chest: the item in each slot, by the game's own name for it.
   *
   * Used by: `itemsInChest` (`src/parsers/chest.ts`), `parseAlchemy`.
   * @see docs/game-data/research.md#the-storage-chest */
  ChestOrder?: string | string[];
  /** How many of that item, slot by slot as `ChestOrder`.
   *
   * Used by: `itemsInChest` (`src/parsers/chest.ts`), `parseAlchemy`.
   * @see docs/game-data/research.md#the-storage-chest */
  ChestQuantity?: string | number[];

  /** Research and the minigames that share its key, a JSON-encoded array of 21
   *  arrays.
   *
   * Used by: `parseResearch`, `src/parsers/research-grid.ts`,
   * `parseSushiStation` (squares 125 and 189, Minehead opponents beaten),
   * `parseMinehead`.
   * @see docs/game-data/research.md
   * @see docs/game-data/minehead.md */
  Research?: string;

  /** Sailing state — JSON-encoded array.
   *  `Sailing[3][N]` = acquired tier of artifact N (0 = not acquired, 1=basic,
   *  2=ancient, 3=eldritch, 4=sovereign, 5=omnipotent, 6=transcendent).
   *  Artifact 39 is the sushi-bucks artifact; tier scales the multiplier
   *  linearly (tier 1 → 2x, tier 6 → 7x). */
  Sailing?: string | unknown[];

  /** Equinox clouds and Weekly Boss state, a JSON-encoded object.
   *
   * Used by: `computeGridAllMulti` (clouds 71, 72 and 76), `parseMinehead`
   * (cloud 41).
   * @see docs/game-data/research.md#clouds
   * @see docs/game-data/minehead.md#what-cuts-depth-charges */
  WeeklyBoss?: string | Record<string, unknown>;

  /** Spelunking save data, a JSON-encoded array of arrays.
   *
   * Used by: `parseSushiStation` (Doublers), `src/parsers/alchemy.ts`,
   * grimoire, tesseract and compass (cost-discount inputs),
   * `readSquareConditions` (Lore Boss 7), `parseMinehead` (doubled upgrades,
   * Legend talent 40).
   * @see docs/game-data/sushi-station.md
   * @see docs/game-data/minehead.md
   * @see docs/game-data/research.md#what-some-grid-squares-wait-for */
  Spelunk?: string;

  /** Menagerie state, a JSON-encoded array of arrays.
   *
   * Used by: `parseSushiStation` (Doublers owned), `parseMinehead` (Minehead
   * Doublers owned).
   * @see docs/game-data/sushi-station.md
   * @see docs/game-data/minehead.md#doublers */
  Menagerie?: string;

  // ── Sushi station / world-7 ─────────────────────────────────────────────
  /** Sushi Station state, a JSON-encoded array of 8 arrays (Board, Plates,
   *  upgrade levels, Fires, fuel/bucks/Shakers, discovery, Knowledge).
   *
   * Used by: `parseSushiStation`, `src/parsers/alchemy.ts` (unique sushi),
   * `boardFromSave` (`src/shared/sushi/board.ts`), `parseMinehead` (kinds of
   * Sushi found).
   * @see docs/game-data/sushi-station.md */
  Sushi?: string;

  // ── Per-character ───────────────────────────────────────────────────────
  /** Per-character skill levels, key `Lv0_<char>`; `[5]` is Alchemy, `[12]`
   *  Lab, `[14]` Divinity, `[20]` Research.
   *
   * Used by: `parseResearch`, `companionBonus` (King Doot's Divinity),
   * `parseSushiStation` (Research level gating the shop), `parseAlchemy`.
   * @see docs/game-data/research.md#characters */
  [lv0Key: `Lv0_${number}`]: number[] | undefined;

  /** Key `Money_<char>`: the coins the character carries.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md */
  [moneyKey: `Money_${number}`]: number | string | undefined;

  /** Key `AFKtarget_<char>`: where the character works; "Laboratory" is the
   *  Lab.
   *
   * Used by: `parseAlchemy`.
   * @see docs/game-data/alchemy.md#lab-bonuses */
  [afkKey: `AFKtarget_${number}`]: string | undefined;

  /** Key `CharacterClass_<char>`: the character's class; 12 is Divine Knight,
   *  16 Royal Guardian.
   *
   * Used by: `parseConstructionSave`.
   * @see docs/game-data/construction.md#which-player-cog-is-which-character */
  [classKey: `CharacterClass_${number}`]: number | undefined;

  /** Key `Exp0_<char>`; `[20]` is the character's Research EXP towards the next
   *  level.
   *
   * Used by: `parseResearch`.
   * @see docs/game-data/research.md#characters */
  [exp0Key: `Exp0_${number}`]: number[] | undefined;

  /** Key `ExpReq0_<char>`; `[20]` is the Research EXP the character's level
   *  needs.
   *
   * Used by: `parseResearch`.
   * @see docs/game-data/research.md#characters */
  [expReq0Key: `ExpReq0_${number}`]: number[] | undefined;

  /** When the character was last saved in play, key `PTimeAway_<char>`; the
   *  largest marks the active character.
   *
   * Used by: `activeCharacterIndex` (`src/parsers/characters.ts`).
   * @see docs/game-data/research.md#characters */
  [playedKey: `PTimeAway_${number}`]: number | undefined;

  // ── Clocks ──────────────────────────────────────────────────────────────
  /** The game's clocks and countdowns, a JSON-encoded object.
   *
   * Used by: `parseResearch` (the game's clock, seconds to the daily reset).
   * @see docs/game-data/research.md#clocks */
  TimeAway?: string | Record<string, unknown>;

  // Forward-compat catch-all: any not-yet-typed game key returns `unknown`.
  // Lift fields out of this into proper named entries when wiring a new parser.
  [key: string]: unknown;
};

/**
 * Companion-collection document at Firebase `_comp/{uid}`. Stored in the
 * envelope's `companion` field — separate from `_data/{uid}` because Idleon
 * writes companions to a different Firestore collection.
 *
 * One-letter keys are the game's; we don't rename them.
 *
 * - `l[]` Acquired-companion list. Each entry is `"index,?,?,?,level"`, level 1
 *         an upgraded one. Read with `companionBonus`
 *         (`src/parsers/companions.ts`).
 * - `e`   Currently-equipped companion, format `"index,tradable"`.
 * - `s`   Pet crystals (currency).
 * - `t`   Last free-claim timestamp.
 * - `x`   Total boxes opened.
 * - `p`   Max storage.
 *
 * Used by: `parseResearch`, `parseSushiStation`, `src/parsers/alchemy.ts`.
 * @see docs/game-data/research.md#companions
 */
export type CompanionRawData = {
  d?: number;
  e?: string;
  l?: string[];
  o?: number[];
  p?: number;
  s?: number;
  t?: number;
  x?: number;
  y?: number;
  [key: string]: unknown;
};
