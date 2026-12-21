// The Burst corpus (map #323, ticket #324): every held Burst on disk, rebuilt
// from the evidence of 2026-12-20/21 so a bench measures real Boards.
// Throwaway research code: lives on `research/burst-corpus`, never merged.
//
// A Board is written as `formatBoard` rows (`parseBoard` reads them back):
// a Tier, `.` empty, `?` Unreadable, `#` locked, a Plate suffix `h`/`c`/`m`.

export type Rows = string[];

/** A Lift as `rules.ts` names it: the Slot and its Tier before and after. */
export type CorpusLift = { position: number; from: number; to: number };

/** What the reads say one drag did. */
export type ReadOutcome =
  | "merge"
  | "swap"
  | "move"
  | "not taken"
  | "other"
  | "unknown";

export type CorpusStep = {
  /** Step index in the Recording's manifest. */
  step: number;
  from: number;
  to: number;
  /** No whole-Board read between this drag and the next (the Arrangement's batch). */
  batched: boolean;
  /** The settled read before this drag (null inside a batch). */
  before: Rows | null;
  /** The settled read after it: the last whole-Board read before the next input. */
  after: Rows | null;
  /** The last read before this drag was a `readSlots` whose `until` ran out. */
  afterTimedOut: boolean;
  /** Epoch ms of the last Frame looked at before the drag (file time). */
  lookBeforeAt: number | null;
  /** Epoch ms of the first and the settled Board read after the drag. */
  firstReadAfterAt: number | null;
  settledReadAfterAt: number | null;
  /** `rules.drag` on `before` (or on the batch's running prediction). */
  predicted: {
    kind: "merge" | "move" | "swap" | "refused";
    lifts: CorpusLift[];
    comboScore: number;
  };
  /** What `before` -> `after` shows. */
  read: {
    kind: ReadOutcome;
    /** Slots other than the pair whose Tier rose by exactly one. */
    lifts: CorpusLift[];
    /** Merged Tier plus lifted Tiers, as `rules.ts` scores a Merge. */
    comboScore: number;
    /** Slots that changed in a way neither the pair nor a lift explains. */
    unexplained: number[];
  } | null;
  /** The read equals the prediction at every Slot. */
  asPredicted: boolean | null;
};

export type SessionCycle = {
  runId: string;
  /** 0-based Cycle of the Auto session (session store order). */
  cycle: number;
  start: number;
  end: number;
  result: string;
  cycleCombo: number | null;
  plannedCombo: number | null;
  arrangement: string | null;
  cookTier: number | null;
  highestTier: number | null;
  merges: number | null;
  windLifts: number | null;
  cooks: number | null;
  filled: number | null;
  owned: number | null;
  bestComboBefore: number | null;
  longestWindChain: { predicted: number; read: number } | null;
  consolidation: unknown;
};

export type RecordedBurst = {
  id: string;
  source: "recording";
  recording: string;
  session: SessionCycle | null;
  /** From the Recording's Save, raised by the Board's highest Tier. */
  context: {
    highestTierEver: number;
    tierLimit: number;
    windOwned: boolean;
    /** Save `Sushi[4][8]`. */
    bestCombo: number | null;
    /** Session `cookTier`; null when the Run has no session. */
    cookTier: number | null;
    saveReceivedAt: number;
  };
  owned: number;
  /** Owned Slots as `#` locked / `.` Slot, with Plate suffixes. */
  slotLayout: Rows;
  highestOnBoard: number;
  /** Every owned Slot holds a sushi at the start: a Fill-hold Burst. */
  full: boolean;
  /** The last whole-Board read before the first drag. */
  boardBefore: Rows;
  /** Inputs other than drags between that read and the first drag. */
  inputsSinceBoardRead: number;
  arrangement: {
    /** Sent back to back and read once (ADR 0021), not one read per Swap. */
    batched: boolean;
    swaps: [number, number][];
    /** The batch's swaps applied to `boardBefore`. */
    prediction: Rows;
    /** The first whole-Board read after the batch. */
    read: Rows | null;
    differs: { position: number; read: string; predicted: string }[];
    /** Swaps sent after that read, before the first Merge. */
    redone: number;
  } | null;
  steps: CorpusStep[];
  boardAfter: Rows | null;
  totals: {
    merges: number;
    moves: number;
    swaps: number;
    notTaken: number;
    readLifts: number;
    predictedLifts: number;
    /** Sum of read Merge scores: the Combo if no Merge gap ever broke it. */
    readComboSum: number;
    stepsNotAsPredicted: number;
  };
  gaps: string[];
};

/** A Burst seen only in log text: no whole Board, but the Arrangement and the plans. */
export type LoggedBurst = {
  id: string;
  source: "run log";
  runId: string;
  session: SessionCycle | null;
  /** Fill hold line: filled before Cooks, planned Combo. */
  hold: { filled: number; owned: number; planned: number; best: number } | null;
  cooks: { count: number; tier: number; read: { position: number; tier: number }[] } | null;
  arrangement: {
    kind: string;
    forecastCombo: number;
    forecastMerges: number;
    asItIsCombo: number;
    asItIsMerges: number;
    swaps: number;
    differs: { position: number; read: string; predicted: string }[];
    redone: number | null;
  } | null;
  plans: { at: number; text: string; combo: number | null; merges: number | null }[];
  chains: { at: number; text: string }[];
  lines: { at: number; level: string; message: string }[];
  gaps: string[];
};

export type Corpus = {
  version: 1;
  builtAt: string;
  sources: Record<string, string>;
  recorded: RecordedBurst[];
  logged: LoggedBurst[];
  /** Session Cycles with neither a Recording nor a run log. */
  summaryOnly: SessionCycle[];
  notes: string[];
};
