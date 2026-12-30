// What one Cook Run did (#250, ADR 0119), as data: its summary log line is
// made from it, and the Knowledge rate reads Creations from it. Nothing keeps
// one after its Run.

/** How a Cycle ended: `frozen` (#243) and `refused` (a Priority refused). */
export type CycleResult = "done" | "failed" | "frozen" | "refused";

/** What the next Cook waits on at the end of the Cycle (see `bottleneck`). */
export type CycleBottleneck = "fuel" | "slots" | "none";

export type ShakerKind = "salt" | "pepper" | "saffron";

export type CycleSummary = {
  readonly start: number;
  readonly end: number;
  readonly result: CycleResult;
  readonly progressBefore: number;
  readonly progressAfter: number;
  /** The highest Tier on the Board at the end (the Save's before a read). */
  readonly highestTier: number;
  /** Tiers never made before this Cycle, now on the Board. */
  readonly newTiers: readonly number[];
  /** The best Combo (the record, `Sushi[4][8]`) before and after the Cycle. */
  readonly bestComboBefore: number;
  readonly bestComboAfter: number;
  /** The best Combo of this Cycle's Bursts; null without Combo Meter. */
  readonly cycleCombo: number | null;
  /** Fuel at the end and the Bottleneck then; null when the Cycle never got there. */
  readonly fuel: number | null;
  readonly bottleneck: CycleBottleneck | null;
  readonly cooks: number;
  readonly merges: number;
  readonly windLifts: number;
  /** Creations per Tier (Cooks, Merge targets, Wind lifts), by Tier. */
  readonly creations: readonly { tier: number; count: number }[];
  /** Fires changed at the park, per column (0-based), as `Fire` ids. */
  readonly fireChanges: readonly {
    column: number;
    from: number;
    to: number;
  }[];
  readonly slotMoves: { readonly done: number; readonly deferred: number };
  readonly unreadable: readonly { position: number; frame?: string }[];
  /** Knowledge levels gained when the Knowledge tab was opened (#251). */
  readonly knowledgeLevels: readonly { tier: number; levels: number }[];
  /**
   * The hold at the end of the Cycle (#252, #261): a Fill hold (Heat of the
   * East Wind owned, ADR 0015) or a Record hold (ADR 0013); whether the Cook Script is
   * holding its Bursts, the Slots filled of the Slots owned, the full-Board
   * Burst's planned Combo (null for a Fill hold without Combo Meter) and the
   * best Combo. Null when no hold applies (Push tier; without the Wind,
   * without Combo Meter) or the Cycle never got to the Burst; absent in
   * summaries kept before #261.
   */
  readonly hold?: {
    readonly kind: "fill" | "record";
    readonly holding: boolean;
    readonly filled: number;
    readonly owned: number;
    readonly plannedCombo: number | null;
    readonly record: number;
  } | null;
  /**
   * The Arrangement the Cook Script picked right before the first Burst on the held
   * full Board (#272, ADR 0018); null when no held Burst was arranged this
   * Cycle; absent in summaries kept before #272.
   */
  readonly arrangement?: "as it is" | "descending" | "sawtooth" | null;
  /**
   * The Consolidations of the Cycle (#275, ADR 0019, 0121): the Merges of
   * Stranded sushi and the Tier limit before and after. Null when none was
   * made or looked for; absent in summaries kept before #275.
   */
  readonly consolidation?: {
    readonly merges: number;
    readonly limitBefore: number;
    readonly limitAfter: number;
  } | null;
  /**
   * The Cook tier the fuel bar shows at the end of the Cycle, as the Cook Script read
   * or set it (#264); null when the Cycle never got to the bar; absent in
   * summaries kept before #264.
   */
  readonly cookTier?: number | null;
  /**
   * Where each held Burst of the Cycle stopped (ADR 0048): `played` plans of
   * the `of` its forecast had, its lift Progress at the stop picked (`now`)
   * and the next Burst's forecast after it (`next`), against both at the
   * forecast's end. `played` is below `plans` when the Burst ran out of
   * Merges first. Empty when no held Burst asked for a stop; absent in
   * summaries kept before #356.
   */
  readonly burstStops?: readonly BurstStopEnd[];
  /**
   * The longest Wind chain of the Cycle's Bursts, as planned and as read
   * (#265); null when no Merge was carried out; absent in summaries kept
   * before #265.
   */
  readonly longestWindChain?: {
    readonly predicted: number;
    readonly read: number;
  } | null;
  /**
   * Milliseconds the Cycle's fill waited on fuel, past what the Fuel bank
   * paid for (ADR 0052): from each round's first wait to its last Cook. Null
   * when it waited for none outside a Fill hold, or in the limited mode;
   * absent in summaries kept before #374.
   */
  readonly fillWaitMs?: number | null;
  /** The pairs kept as the Board was not full enough for a Burst (ADR 0121). */
  readonly pairsKept?: number;
  /** No Cook of this Cook tier can ever be paid: it costs more fuel than the
   *  cap holds. */
  readonly isCookUnpaid?: boolean;
  /** Presses of the Cook button in a row the game took none of at the Cycle's
   *  end, with a Slot empty and fuel counted for a Cook; 0 when it took them. */
  readonly pressesLost?: number;
  /** The Board ended full with no pair to Merge, so only another Slot makes
   *  room for a Cook (ADR 0121). */
  readonly isStaircase?: boolean;
  /** Whether a Slot is left to buy. */
  readonly isSlotToBuy?: boolean;
};

/** A held Burst's stop, as the Cycle summary keeps it (ADR 0048). */
export type BurstStopEnd = {
  /** The plans the Burst played. */
  readonly played: number;
  /** The plans the stop picked, of the forecast's `of`. */
  readonly plans: number;
  readonly of: number;
  readonly now: number;
  readonly next: number;
  readonly fullNow: number;
  readonly fullNext: number;
};
