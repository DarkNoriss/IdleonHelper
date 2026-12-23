/**
 * The Buy order (#368, ADR 0054): in which order Research Points are spent on
 * the Grid squares. This is the one place to change it. Everything else reads
 * it from here, and buy-plan.test.ts checks that a change is legal: from an
 * empty grid each square can be bought at its turn, and all of them are.
 */
import type { SquareCondition } from "@/types/research";

/** Why a square stands where it does. */
export type BuyReason =
  | "opensMinehead"
  | "opener"
  | "timeAway"
  | "minigame"
  | "rest";

export type BuyStep =
  /** The EXP squares, by computed gain for a point: the `best` while one adds
   *  LEAST_EXP_A_POINT, or all that are left. */
  | { readonly exp: "best" | "left" }
  /** Squares by index, each up to a level, or to its maximum. */
  | {
      readonly why: BuyReason;
      readonly squares: readonly (readonly [index: number, to?: number])[];
    };

/** The least an EXP square must add for a point to come before the rest. */
export const LEAST_EXP_A_POINT = 0.01;

/** Bought before everything while no Grid shape is there to move: a level of it
 *  is what measures the Additive part then (#370). */
export const MEASURING_SQUARE = 110;

export const BUY_ORDER: readonly BuyStep[] = [
  // One point opens Minehead, which gives a Lens later. No formula sees that.
  { why: "opensMinehead", squares: [[129, 1]] },
  { exp: "best" },
  {
    why: "opener",
    squares: [
      [90, 1], // K8 Observationalistic
      [89, 1], // J8 Tiny Cogs
      [149], // J5 Glimbo Linguistics
      [150, 2], // K5 Masterclass Research
      [151, 2], // L5 Spelunking Research
      [169, 1], // J4 Glimbo BOGO Offer
      [189, 1], // J3 Sushi Station Linguistics
      [88, 1], // I8 Sticker Depot
      [109], // J7 Transcendent Artifacts
      [87, 1], // H8 Gaming Zuperbits
      [86, 1], // G8 Equinox Nightmares
      [106, 1], // G7 The Maw
      [128], // I6 Eclectic Sigils
      [108, 1], // I7 Rat King of Olde
      [69, 1], // J9 Adequate Sized, Actually
      [49, 1], // J10 Polymer Refinery
      [48, 1], // I10 Materials Science, partly the way to H10
      [47, 1], // H10 Sticker-it To Em!
      [105], // F7 Revival of the Undead Battalion
      [171, 1], // L4 Day 'N' Nite, partly the way to N4
      [172, 1], // M4 Well Dressed, partly the way to N4
      [173], // N4 Divine Design
    ],
  },
  { exp: "left" },
  {
    why: "timeAway",
    squares: [
      [111], // L7 Research AFK Gains
      [71], // L9 Powered Down Research
    ],
  },
  {
    why: "minigame",
    squares: [
      [129], // J6 Mr Minehead Linguistics
      [189], // J3 Sushi Station Linguistics
      [188], // I3 Shakin' It
      [148], // I5 More of that Minehead Money Pls
      [147], // H5 Depth Charge Rematch!
      [167], // H4 Minehead Damagio
      [166], // G4 Minehead Copium
      [146], // G5 Risky Strategy
      [187], // H3 Jelly Operator Linguistics
      [186], // G3 Daily Operating Procedure
      [185], // F3 Cellular Warfare
    ],
  },
  {
    why: "rest",
    squares: [
      [86], // G8 Equinox Nightmares
      [88], // I8 Sticker Depot
      [87], // H8 Gaming Zuperbits
      [106], // G7 The Maw
      [108], // I7 Rat King of Olde
      [89], // J8 Tiny Cogs
      [69], // J9 Adequate Sized, Actually
      [49], // J10 Polymer Refinery
      [48], // I10 Materials Science
      [47], // H10 Sticker-it To Em!
      [130], // K6 Legendary Yellow Fever
      [132], // M6 Legendary Brown Fever, before L6 by the owner's word (#412)
      [131], // L6 Legendary Red Fever
      [152], // M5 Legendary Green Fever
      [165], // F4 Lil' Baby Menagerie
      [164], // E4 Menagerie Missionary
      [127], // H6 Eclectoplasmaticism: #368's table left it out
      [126], // G6 Insta Skips
      [170], // K4 All Quick All Done
      [171], // L4 Day 'N' Nite
      [172], // M4 Well Dressed
      [169], // J4 Glimbo BOGO Offer
      [168], // I4 Glimbo Insider Trading Secrets
      [67], // H9 Stickery Crowns
      [107], // H7 Palettable Crowns
      [190], // K3 Masterius Cookerius
      [191], // L3 Royal Rewards
      [210], // K2 Oresome Munchers
    ],
  },
];

/** The squares that do nothing before the player has something elsewhere in
 *  the game. They are passed over until then. */
export const SQUARE_CONDITIONS: ReadonlyMap<number, SquareCondition> = new Map([
  [67, "firstCrown"],
  [68, "firstCrown"],
  [105, "boat400"],
  [107, "firstCrown"],
  [125, "button"],
  [126, "button"],
  [127, "loreBoss7"],
  [128, "loreBoss7"],
  [190, "cookingMastery"],
]);
