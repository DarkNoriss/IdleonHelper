/** Minehead as the Save has it, on plain data. What a number leads to (HP,
 *  Depth Charges, costs) is a rule, not a Save field. A field that the Save
 *  lacks or that cannot be read is null: unknown, never 0 or "no". The Save
 *  shows neither a running Minehead game nor a loss.
 *  @see docs/game-data/minehead.md */
export type MineheadSave = {
  /** Whether Grid square 129, which opens Minehead, has a level. */
  open: boolean | null;
  /** Opponents beaten, which is also the index of the next one. It goes on past
   *  the 32 there are. */
  opponentsBeaten: number | null;
  mineCurrency: number | null;
  /** The best Hit ever. */
  bestHit: number | null;
  /** Daily tries left. A game takes its try at START. */
  triesLeft: number | null;
  /** The level of Grid square 147, which gives more daily tries. */
  square147: number | null;
  /** The game's clock when it wrote the Save, Unix time in seconds. */
  gameClock: number | null;
  /** Seconds of the game's clock to the daily reset. */
  secondsToReset: number | null;
  /** The level of each of the 29 Minehead upgrades, in the game's order. */
  upgradeLevels: (number | null)[];
  /** The Minehead upgrades that hold a Minehead Doubler, by index. */
  doubledUpgrades: number[] | null;
  /** Minehead Doublers owned, placed or not. */
  doublersOwned: number | null;
  /** Jelly Operator bosses beaten: one of its bonuses is a Golden Tile. */
  jellyBosses: number | null;
  /** The level of the Summereading Shrine, which the Dancing Coral bonus in
   *  base damage and Mine Currency goes by. Not that bonus. */
  summereadingLevel: number | null;
  /** The tier of the Sailing artifact that raises base damage. */
  damageArtifact: number | null;
  /** The bonus of Grid square 146 in percent: Big Hit Combos adds up with it. */
  square146: number | null;
  /** The level of Grid square 166, which can save from a Depth Charge. */
  square166: number | null;
  /** Kinds of Sushi found: from some on every Minehead upgrade costs less. */
  sushiKinds: number | null;
  depthChargeCuts: DepthChargeCuts;
};

/** What outside Minehead takes Depth Charges away. With one of them null the
 *  number of Depth Charges is unknown too. */
export type DepthChargeCuts = {
  /** Super Bit 66. */
  superBit66: boolean | null;
  /** Equinox cloud 41. */
  cloud41: boolean | null;
  /** Jade Emporium bonus 45. */
  emporium45: boolean | null;
  /** The level of Legend talent 40, not the cut it gives. */
  legendTalent40: number | null;
};
