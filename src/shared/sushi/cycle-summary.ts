// The Cycle summary (#250, ADR 0012, 0013): what one Auto Cycle did, as
// data. Auto renders its summary log line from it, the main process keeps
// one Auto session's summaries per Queue item, and the view reads them.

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
  /** Bucks by the Save less what this Cycle spent, and bucks per hour. */
  readonly bucks: number;
  readonly bucksPerHour: number;
  /** Fuel at the end and the Bottleneck then; null when the Cycle never got there. */
  readonly fuel: number | null;
  readonly bottleneck: CycleBottleneck | null;
  readonly cooks: number;
  readonly merges: number;
  readonly windLifts: number;
  readonly saltLifts: number;
  /** Creations per Tier (Cooks, Merge targets, Wind and Salt lifts), by Tier. */
  readonly creations: readonly { tier: number; count: number }[];
  readonly upgradesBought: readonly { id: number; level: number }[];
  /** Fires changed at the park, per column (0-based), as `Fire` ids. */
  readonly fireChanges: readonly {
    column: number;
    from: number;
    to: number;
  }[];
  readonly slotMoves: { readonly done: number; readonly deferred: number };
  readonly shakersUsed: readonly { shaker: ShakerKind; count: number }[];
  readonly unreadable: readonly { position: number; frame?: string }[];
  /** Knowledge levels gained when the Knowledge tab was opened (#251). */
  readonly knowledgeLevels: readonly { tier: number; levels: number }[];
  /**
   * The hold at the end of the Cycle (#252, #261): a Fill hold (Heat of the
   * East Wind owned, ADR 0015) or a Record hold (ADR 0013); whether Auto is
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
   * The Arrangement Auto picked right before the first Burst on the held
   * full Board (#272, ADR 0018); null when no held Burst was arranged this
   * Cycle; absent in summaries kept before #272.
   */
  readonly arrangement?: "as it is" | "descending" | "sawtooth" | null;
  /**
   * The Consolidation after the Cycle's last held Burst (#275, ADR 0019):
   * the Merges of Stranded sushi and the Tier limit before and after. Null
   * when no held Burst played; absent in summaries kept before #275.
   */
  readonly consolidation?: {
    readonly merges: number;
    readonly limitBefore: number;
    readonly limitAfter: number;
  } | null;
  /**
   * The Cook tier the fuel bar shows at the end of the Cycle, as Auto read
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
   * when the Cycle does not stay for fuel (no Fill hold, the limited mode);
   * absent in summaries kept before #374.
   */
  readonly fillWaitMs?: number | null;
  readonly nextCycleAt: number;
  readonly nextCycleWhy: string;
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

/** One Auto session (one Auto Queue item) as the store lists it. */
export type SessionInfo = {
  /** The Queue item's id. */
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly cycles: number;
};

/** A Cycle summary as it lands, with its session. */
export type CycleSummaryAdded = {
  readonly sessionId: string;
  readonly summary: CycleSummary;
};
