// Builds the Burst corpus (map #323, ticket #324) from the evidence on disk.
//
//   bun research/burst-corpus/build.ts [--out research/burst-corpus/corpus.json]
//
// Sources (override with env): CORPUS_DIR (the dev-corpus copy: runs/,
// sessions/), RECORDINGS_DIR (world7.sushiStation.sushi Recordings).
// Reads only; writes the one output file.

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Recording, RecordedLook } from "../../src/bun/game/recording";
import type { SlotsRead } from "../../src/bun/game/game";
import {
  boardFromRead,
  slotPositions,
  sushiSaveOf,
  type SushiSave,
} from "../../src/bun/scripts/world7/sushi-station/board-reader";
import {
  type Board,
  contextFromSave,
  formatBoard,
  highestOn,
  POSITIONS,
  slotName,
  type Sushi,
  sushiAt,
  tierLimit,
} from "../../src/shared/sushi/board";
import { drag } from "../../src/shared/sushi/rules";
import type {
  Corpus,
  CorpusLift,
  CorpusStep,
  LoggedBurst,
  ReadOutcome,
  RecordedBurst,
  SessionCycle,
} from "./types";

const LOCAL = process.env.LOCALAPPDATA ?? "C:/Users/darkn/AppData/Local";
const CORPUS_DIR =
  process.env.CORPUS_DIR ?? join(LOCAL, "com.idleon.helper/dev-corpus/2026-12-21");
const RECORDINGS_DIR =
  process.env.RECORDINGS_DIR ??
  join(LOCAL, "com.idleon.helper/dev/recordings/world7.sushiStation.sushi");
const outArg = process.argv.indexOf("--out");
const OUT =
  outArg > 0 ? process.argv[outArg + 1]! : join(import.meta.dir, "corpus.json");

// ---------------------------------------------------------------- sessions

const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

const loadSessions = (): SessionCycle[] => {
  const dir = join(CORPUS_DIR, "sessions");
  const cycles: SessionCycle[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".jsonl"))) {
    const runId = basename(file, ".jsonl");
    readFileSync(join(dir, file), "utf8")
      .split("\n")
      .filter((l) => l.trim() !== "")
      .forEach((line, cycle) => {
        const o = JSON.parse(line) as Record<string, any>;
        cycles.push({
          runId,
          cycle,
          start: o.start,
          end: o.end,
          result: o.result,
          cycleCombo: num(o.cycleCombo),
          plannedCombo: num(o.hold?.plannedCombo),
          arrangement: o.arrangement ?? null,
          cookTier: num(o.cookTier),
          highestTier: num(o.highestTier),
          merges: num(o.merges),
          windLifts: num(o.windLifts),
          cooks: num(o.cooks),
          filled: num(o.hold?.filled),
          owned: num(o.hold?.owned),
          bestComboBefore: num(o.bestComboBefore),
          longestWindChain: o.longestWindChain ?? null,
          consolidation: o.consolidation ?? null,
        });
      });
  }
  return cycles.sort((a, b) => a.start - b.start);
};

// -------------------------------------------------------------- recordings

const SLOTS = slotPositions();
const slotAt = (p: { x: number; y: number }): number =>
  SLOTS.findIndex((s) => s.x === p.x && s.y === p.y);

type BoardLook = { board: Board; at: number | null; timedOut: boolean };

const isBoardRead = (
  look: RecordedLook
): look is Extract<RecordedLook, { op: "readSlots" }> =>
  look.op === "readSlots" &&
  look.request.positions.length === POSITIONS &&
  look.request.positions[0]!.x === SLOTS[0]!.x &&
  look.request.positions[0]!.y === SLOTS[0]!.y;

/** Recording folder name `2026-12-20T14-44-10-732Z` as epoch ms. */
const folderTime = (name: string): number => {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/.exec(name);
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : NaN;
};

const sushiText = (s: Sushi | undefined): string =>
  s === undefined ? "#" : s === null ? "." : `${s}`;

const sameSushi = (a: Board, b: Board, at: number): boolean =>
  sushiAt(a, at) === sushiAt(b, at);

const readOutcome = (
  before: Board,
  after: Board,
  from: number,
  to: number
): NonNullable<CorpusStep["read"]> => {
  const changed: number[] = [];
  for (let at = 0; at < POSITIONS; at++) {
    if (!sameSushi(before, after, at)) {
      changed.push(at);
    }
  }
  const b = (at: number) => sushiAt(before, at);
  const a = (at: number) => sushiAt(after, at);
  let kind: ReadOutcome = "other";
  let pair: number[] = [];
  if (changed.length === 0) {
    kind = "not taken";
  } else if (
    typeof b(from) === "number" &&
    b(from) === b(to) &&
    a(from) === null &&
    a(to) === (b(to) as number) + 1
  ) {
    kind = "merge";
    pair = [from, to];
  } else if (a(from) === b(to) && a(to) === b(from)) {
    kind = b(to) === null ? "move" : "swap";
    pair = [from, to];
  }
  const lifts: CorpusLift[] = [];
  const unexplained: number[] = [];
  for (const at of changed) {
    if (pair.includes(at)) {
      continue;
    }
    const x = b(at);
    const y = a(at);
    if (kind === "merge" && typeof x === "number" && y === x + 1) {
      lifts.push({ position: at, from: x, to: y });
    } else {
      unexplained.push(at);
    }
  }
  const comboScore =
    kind === "merge"
      ? (a(to) as number) + lifts.reduce((s, l) => s + l.to, 0)
      : 0;
  return { kind, lifts, comboScore, unexplained };
};

const boardsEqual = (a: Board, b: Board): boolean => {
  for (let at = 0; at < POSITIONS; at++) {
    if (!sameSushi(a, b, at)) {
      return false;
    }
  }
  return true;
};

const differences = (read: Board, predicted: Board) => {
  const out: { position: number; read: string; predicted: string }[] = [];
  for (let at = 0; at < POSITIONS; at++) {
    if (!sameSushi(read, predicted, at)) {
      out.push({
        position: at,
        read: sushiText(sushiAt(read, at)),
        predicted: sushiText(sushiAt(predicted, at)),
      });
    }
  }
  return out;
};

const isFull = (board: Board): boolean =>
  board.positions.every((p) => p.kind === "locked" || p.sushi !== null);

const layoutOf = (board: Board): string[] =>
  formatBoard({
    fires: board.fires,
    positions: board.positions.map((p) =>
      p.kind === "locked" ? p : { ...p, sushi: null }
    ),
  });

const buildRecording = (
  dir: string,
  sessions: SessionCycle[]
): { bursts: RecordedBurst[]; runId: string | null; notes: string[] } => {
  const name = basename(dir);
  const notes: string[] = [];
  const recording = JSON.parse(
    readFileSync(join(dir, "recording.json"), "utf8")
  ) as Recording;
  const saveRead = recording.saves?.find((s) => s.answer !== null);
  if (saveRead?.answer == null) {
    return { bursts: [], runId: null, notes: [`${name}: no Save`] };
  }
  const save = sushiSaveOf({
    save: JSON.parse(readFileSync(join(dir, saveRead.answer.file), "utf8")),
    lastUpdated: saveRead.answer.lastUpdated,
    receivedAt: saveRead.answer.receivedAt,
    fromCache: saveRead.answer.fromCache,
  }) as SushiSave;

  const mtime = new Map<string, number | null>();
  const timeOf = (frame: string | undefined): number | null => {
    if (frame === undefined) {
      return null;
    }
    if (!mtime.has(frame)) {
      try {
        mtime.set(frame, statSync(join(dir, frame)).mtimeMs);
      } catch {
        mtime.set(frame, null);
      }
    }
    return mtime.get(frame)!;
  };
  // Never let the Save label an Unreadable Slot: it is the Run's first Save.
  const never = () => Number.POSITIVE_INFINITY;
  const steps = recording.steps.map((s, i) => {
    const reads: BoardLook[] = s.looks.filter(isBoardRead).map((l) => ({
      board: boardFromRead(l.result as SlotsRead, save, never).board,
      at: timeOf(l.frame),
      timedOut: (l.result as SlotsRead).timedOut,
    }));
    const lastLookAt = [...s.looks]
      .reverse()
      .map((l) => timeOf(l.frame))
      .find((t) => t !== null);
    const input = s.input;
    let dragged: { from: number; to: number } | null = null;
    if (input?.op === "drag" || input?.op === "dragFor") {
      const from = slotAt(input.start);
      const to = slotAt(input.end);
      if (from >= 0 && to >= 0) {
        dragged = { from, to };
      }
    }
    return { i, reads, lastLookAt: lastLookAt ?? null, input, dragged };
  });

  // Match the Auto session: its first Cycle starts within 3 min of the folder.
  const t0 = folderTime(name);
  const firstCycles = sessions.filter((c) => c.cycle === 0);
  const match = firstCycles.find(
    (c) => c.start >= t0 - 5_000 && c.start - t0 < 180_000
  );
  const runId = match?.runId ?? null;
  const runCycles = sessions.filter((c) => c.runId === runId);

  const bursts: RecordedBurst[] = [];
  let lastRead: BoardLook | null = null;
  let inputsSince = 0;
  let i = 0;
  while (i < steps.length) {
    const s = steps[i]!;
    if (s.reads.length > 0) {
      lastRead = s.reads.at(-1)!;
      inputsSince = 0;
    }
    if (s.dragged === null || lastRead === null) {
      if (s.input !== undefined && s.dragged === null) {
        inputsSince++;
      }
      i++;
      continue;
    }
    // A run of drags: steps i..j-1 all end in a drag.
    let j = i;
    while (j < steps.length && steps[j]!.dragged !== null) {
      j++;
    }
    const boardBefore = lastRead.board;
    const sinceRead = inputsSince;
    const context = contextFromSave(save, boardBefore);
    const corpusSteps: CorpusStep[] = [];
    let running: Board = boardBefore;
    for (let k = i; k < j; k++) {
      const st = steps[k]!;
      const { from, to } = st.dragged!;
      const before = st.reads.at(-1)?.board ?? null;
      const next = steps[k + 1];
      const afterRead = next?.reads.at(-1) ?? null;
      const after = afterRead?.board ?? null;
      if (before !== null) {
        running = before;
      }
      const outcome = drag(running, context, from, to);
      const predicted =
        outcome.kind === "refused"
          ? { kind: "refused" as const, lifts: [], comboScore: 0 }
          : {
              kind: outcome.kind,
              lifts: outcome.lifts.map((l) => ({ ...l })),
              comboScore: outcome.comboScore,
            };
      const predictedBoard = outcome.kind === "refused" ? running : outcome.board;
      running = predictedBoard;
      const read =
        before !== null && after !== null
          ? readOutcome(before, after, from, to)
          : null;
      corpusSteps.push({
        step: st.i,
        from,
        to,
        batched: after === null,
        before: before === null ? null : formatBoard(before),
        after: after === null ? null : formatBoard(after),
        afterTimedOut: next?.reads.some((r) => r.timedOut) ?? false,
        lookBeforeAt: st.lastLookAt,
        firstReadAfterAt: next?.reads[0]?.at ?? null,
        settledReadAfterAt: afterRead?.at ?? null,
        predicted,
        read,
        asPredicted:
          after === null || before === null
            ? null
            : boardsEqual(after, predictedBoard),
      });
      if (after !== null) {
        running = after;
      }
    }
    const lastAfter = steps[j]?.reads.at(-1) ?? null;
    if (steps[j] !== undefined && steps[j]!.reads.length > 0) {
      lastRead = steps[j]!.reads.at(-1)!;
    }
    const merges = corpusSteps.filter((c) => c.read?.kind === "merge").length;
    i = j;
    inputsSince = 0;
    if (merges === 0) {
      continue; // a run of Moves (Parked layout) or Swaps alone: no Burst
    }

    // The Arrangement: the drags before the first Merge. Since ADR 0021 they
    // go as one batch read once after (`batched`); before it, one read each.
    let arrangement: RecordedBurst["arrangement"] = null;
    const firstMerge = corpusSteps.findIndex(
      (c) => c.read?.kind === "merge" || c.predicted.kind === "merge"
    );
    const leading = corpusSteps.slice(0, Math.max(0, firstMerge));
    // "as it is": a Swap before the first Merge is the plan's, not an Arrangement.
    const asItIs = runCycles[bursts.length]?.arrangement === "as it is";
    if (leading.length > 0 && !asItIs) {
      // The batch runs through the first drag with a read after it.
      const end = corpusSteps[0]!.batched
        ? leading.findIndex((c) => !c.batched)
        : leading.length - 1;
      const batch = leading.slice(0, (end < 0 ? leading.length - 1 : end) + 1);
      let p = boardBefore;
      for (const c of batch) {
        const o = drag(p, context, c.from, c.to);
        if (o.kind !== "refused") {
          p = o.board;
        }
      }
      const readBoard =
        steps.find((s) => s.i === batch.at(-1)!.step + 1)?.reads[0]?.board ??
        null;
      arrangement = {
        batched: corpusSteps[0]!.batched,
        swaps: batch.map((c) => [c.from, c.to]),
        prediction: formatBoard(p),
        read: readBoard ? formatBoard(readBoard) : null,
        differs: readBoard ? differences(readBoard, p) : [],
        redone: leading.length - batch.length,
      };
    }

    const n = bursts.length;
    const session = runCycles[n] ?? null;
    const gaps = [
      "no log text: the Arrangement's forecast Combo and kind, and each plan, are not in a Recording",
    ];
    if (session === null) {
      gaps.push(
        runId === null
          ? "no Auto session matches this Recording: no cycleCombo or plannedCombo"
          : `the session has no Cycle ${n}`
      );
    } else if (session.merges !== null && session.merges !== merges) {
      gaps.push(
        `merges read ${merges}, session ${session.merges} (the session counts Consolidation Merges too)`
      );
    }
    if (sinceRead > 0) {
      gaps.push(
        `${sinceRead} inputs between the last whole-Board read and the first drag (Fires, Cooks or tabs): boardBefore may miss a Cook`
      );
    }
    const timedOut = corpusSteps.filter((c) => c.afterTimedOut).length;
    if (timedOut > 0) {
      gaps.push(`${timedOut} reads after a drag ran out their until`);
    }
    bursts.push({
      id: `${name}#${n}`,
      source: "recording",
      recording: name,
      session,
      context: {
        highestTierEver: context.highestTierEver,
        tierLimit: tierLimit(context),
        windOwned: context.windOwned,
        bestCombo: save.stats[8] ?? null,
        cookTier: session?.cookTier ?? null,
        saveReceivedAt: save.receivedAt,
      },
      owned: boardBefore.positions.filter((p) => p.kind === "slot").length,
      slotLayout: layoutOf(boardBefore),
      highestOnBoard: highestOn(boardBefore),
      full: isFull(boardBefore),
      boardBefore: formatBoard(boardBefore),
      inputsSinceBoardRead: sinceRead,
      arrangement,
      steps: corpusSteps,
      boardAfter: lastAfter ? formatBoard(lastAfter.board) : null,
      totals: {
        merges,
        moves: corpusSteps.filter((c) => c.read?.kind === "move").length,
        swaps: corpusSteps.filter((c) => c.read?.kind === "swap").length,
        notTaken: corpusSteps.filter((c) => c.read?.kind === "not taken")
          .length,
        readLifts: corpusSteps.reduce(
          (s, c) => s + (c.read?.lifts.length ?? 0),
          0
        ),
        predictedLifts: corpusSteps.reduce(
          (s, c) => s + (c.batched ? 0 : c.predicted.lifts.length),
          0
        ),
        readComboSum: corpusSteps.reduce(
          (s, c) => s + (c.read?.comboScore ?? 0),
          0
        ),
        stepsNotAsPredicted: corpusSteps.filter((c) => c.asPredicted === false)
          .length,
      },
      gaps,
    });
  }
  return { bursts, runId, notes };
};

// ----------------------------------------------------------------- run logs

const SLOT_RE = /r(\d)c(\d+)/;
const slotOf = (text: string): number => {
  const m = SLOT_RE.exec(text)!;
  return Number(m[1]) * 15 + Number(m[2]);
};

const buildRunLog = (file: string, sessions: SessionCycle[]): LoggedBurst[] => {
  const runId = basename(file, ".jsonl");
  const entries = readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim() !== "")
    .map((l) => JSON.parse(l) as Record<string, any>);
  if (entries[0]?.scriptId !== "world7.sushiStation.sushi") {
    return [];
  }
  const cycles: Record<string, any>[][] = [];
  for (const e of entries) {
    if (e.phase === "start") {
      cycles.push([]);
    } else if (e.phase === "log") {
      cycles.at(-1)?.push(e);
    }
  }
  const runCycles = sessions.filter((c) => c.runId === runId);
  return cycles.flatMap((lines, n): LoggedBurst[] => {
    const burstAt = lines.findIndex((l) =>
      String(l.message).includes("Burst on the full Board")
    );
    if (burstAt < 0) {
      return [];
    }
    const msg = (l: Record<string, any>) => String(l.message);
    const find = (re: RegExp) => {
      for (const l of lines) {
        const m = re.exec(msg(l));
        if (m) {
          return m;
        }
      }
      return null;
    };
    const hold = find(/Fill hold: (\d+) of (\d+) Slots, planned (\d+) vs best (\d+)/);
    const cookLine = find(/cook — (\d+) Cooks of Tier (\d+), read: (.*)$/);
    const arrange = find(
      /arrange — ([a-z ]+): forecast Burst .*?, (\d+) Merges, Combo (\d+), against .*?, (\d+) Merges, Combo (\d+) as it is; (\d+) Swaps/
    );
    const replan = find(/differs from the Prediction at (.*?) \(read\/predicted\)/);
    const redone = find(/(\d+) Swaps? redone/);
    const differs =
      replan === null
        ? []
        : [...replan[1]!.matchAll(/(r\d+c\d+) (\S+)\/(\S+)/g)].map((m) => ({
            position: slotOf(m[1]!),
            read: m[2]!.replace(/^T/, ""),
            predicted: m[3]!.replace(/^T/, ""),
          }));
    const burstLines = lines.slice(burstAt);
    const session = runCycles[n] ?? null;
    const gaps = [
      "no whole Board: a run log lists only the Slots a line is about (Cooks read, chain lifts, Prediction misses); the sushi left from the last Cycle is never listed",
    ];
    if (session === null) {
      gaps.push(`the session store has no Cycle ${n} of this run (cancelled Cycle)`);
    }
    return [
      {
        id: `${runId}#${n}`,
        source: "run log",
        runId,
        session,
        hold: hold
          ? {
              filled: Number(hold[1]),
              owned: Number(hold[2]),
              planned: Number(hold[3]),
              best: Number(hold[4]),
            }
          : null,
        cooks: cookLine
          ? {
              count: Number(cookLine[1]),
              tier: Number(cookLine[2]),
              read: [...cookLine[3]!.matchAll(/(r\d+c\d+) T(\d+)/g)].map((m) => ({
                position: slotOf(m[1]!),
                tier: Number(m[2]),
              })),
            }
          : null,
        arrangement: arrange
          ? {
              kind: arrange[1]!,
              forecastMerges: Number(arrange[2]),
              forecastCombo: Number(arrange[3]),
              asItIsMerges: Number(arrange[4]),
              asItIsCombo: Number(arrange[5]),
              swaps: Number(arrange[6]),
              differs,
              redone: redone ? Number(redone[1]) : null,
            }
          : null,
        plans: burstLines
          .filter((l) => msg(l).startsWith("sushi-auto: plan —"))
          .map((l) => ({
            at: l.t,
            text: msg(l),
            combo: Number(/Combo (\d+)/.exec(msg(l))?.[1] ?? NaN) || null,
            merges: Number(/(\d+) Merges?/.exec(msg(l))?.[1] ?? NaN) || null,
          })),
        chains: burstLines
          .filter((l) => msg(l).startsWith("sushi-auto: Wind chain —"))
          .map((l) => ({ at: l.t, text: msg(l) })),
        lines: lines.map((l) => ({ at: l.t, level: l.level, message: msg(l) })),
        gaps,
      },
    ];
  });
};

// -------------------------------------------------------------------- main

const sessions = loadSessions();
const recorded: RecordedBurst[] = [];
const notes: string[] = [];
const recordedRuns = new Set<string>();
for (const name of readdirSync(RECORDINGS_DIR).sort()) {
  const dir = join(RECORDINGS_DIR, name);
  try {
    statSync(join(dir, "recording.json"));
  } catch {
    continue;
  }
  const { bursts, runId, notes: n } = buildRecording(dir, sessions);
  notes.push(...n);
  recorded.push(...bursts);
  for (const b of bursts) {
    if (b.session) {
      recordedRuns.add(`${b.session.runId}#${b.session.cycle}`);
    }
  }
  if (bursts.length === 0) {
    notes.push(`${name}: no Burst (${runId ?? "no session"})`);
  }
}
const runsDir = join(CORPUS_DIR, "runs");
const logged = readdirSync(runsDir)
  .filter((f) => f.endsWith(".jsonl"))
  .flatMap((f) => buildRunLog(join(runsDir, f), sessions));
const loggedRuns = new Set(
  logged.flatMap((b) => (b.session ? [`${b.session.runId}#${b.session.cycle}`] : []))
);
const summaryOnly = sessions.filter(
  (c) =>
    !recordedRuns.has(`${c.runId}#${c.cycle}`) &&
    !loggedRuns.has(`${c.runId}#${c.cycle}`)
);

const corpus: Corpus = {
  version: 1,
  builtAt: new Date().toISOString(),
  sources: { corpus: CORPUS_DIR, recordings: RECORDINGS_DIR },
  recorded,
  logged,
  summaryOnly,
  notes,
};
writeFileSync(OUT, JSON.stringify(corpus));
console.log(
  `${recorded.length} recorded Bursts (${recorded.filter((b) => b.full).length} on a full Board), ${logged.length} logged Bursts, ${summaryOnly.length} session Cycles with no Board -> ${OUT}`
);
for (const b of recorded) {
  console.log(
    [
      b.id,
      b.session ? `${b.session.runId.slice(0, 8)}#${b.session.cycle}` : "-",
      `full ${b.full}`,
      `owned ${b.owned}`,
      `hi ${b.highestOnBoard}`,
      `limit ${b.context.tierLimit}`,
      `arr ${b.arrangement ? `${b.arrangement.batched ? "batch " : "one by one "}${b.arrangement.swaps.length} swaps, ${b.arrangement.differs.length} differ, ${b.arrangement.redone} redone` : "none"}`,
      `merges ${b.totals.merges}/${b.session?.merges ?? "?"}`,
      `lifts ${b.totals.readLifts}/${b.session?.windLifts ?? "?"}`,
      `comboSum ${b.totals.readComboSum} vs cycleCombo ${b.session?.cycleCombo ?? "?"} planned ${b.session?.plannedCombo ?? "?"}`,
      `notPred ${b.totals.stepsNotAsPredicted}`,
      `notTaken ${b.totals.notTaken}`,
    ].join(" | ")
  );
}
void slotName;
