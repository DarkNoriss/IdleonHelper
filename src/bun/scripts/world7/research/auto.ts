// Research Auto (#420, #372): looks at the Save, and when something is due
// plays one Research Cycle: plan, Observation trip, World 7 town, buys, Lenses,
// Grid shapes, and back to the character's map. It then says when to look
// again. The jobs are those of the one-use modes, with one plan for all.
//
// A job that fails does not stop the ones after it, unless they need a Save
// that shows what it did. A stop and Frozen Frames end it where it is.

import { errorMessage } from "../../../../shared/error-message";
import {
  MOST_DRIFT,
  outsideFromRates,
  outsideOf,
} from "../../../../shared/research/additive-part";
import type {
  CycleEnd,
  ResearchCycleSummary,
} from "../../../../shared/research/cycle-summary";
import {
  decideDue,
  type DuePlan,
  type DueSave,
  layoutBasis,
  nextLook,
  type ResearchJob,
  type ResearchSwitches,
  settle,
  type Verdicts,
} from "../../../../shared/research/due";
import { dueWords } from "../../../../shared/research/due-words";
import type {
  LensJob,
  LensJobRequest,
} from "../../../../shared/research/lens-job";
import type {
  PlanAnswer,
  PlanJobInput,
} from "../../../../shared/research/plan";
import {
  lensSum,
  type OutsideMultiplier,
  type SavedAccount,
} from "../../../../shared/research/rules";
import type {
  ShapeJob,
  ShapeJobRequest,
} from "../../../../shared/research/shape-job";
import { reachOf } from "../../../../shared/research/trip";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { ResearchBuy } from "../../../../types/scripts";
import type { RunSave } from "../../../save/run-save";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { endsHere } from "../../_shared/away/go-away";
import type { BackFromBefore } from "../../_shared/away/way-home";
import { FrozenFrames } from "../../_shared/back-off";
import type { AutoResult, WorkEnd } from "../../define-script";
import type { AutoMemory } from "./auto-memory";
import { createBuyWork } from "./buy";
import { createLensWork } from "./lenses";
import {
  createResearchCheck,
  type FormulaOff,
  type ResearchCheck,
  ScreenDisagrees,
  type Total,
} from "./research-check";
import { type Memories, researchNow } from "./research-now";
import { createShapeWork } from "./shapes";
import { createTrip } from "./trip";
import { type Away, goAway, type VisitDeps } from "./visit";

export type AutoDeps = VisitDeps & {
  save: RunSave;
  memories: Memories;
  auto: AutoMemory;
  /** The Queue item's id. */
  sessionId: string;
  switches: ResearchSwitches;
  /** They plan off the Bun main thread (ADR 0014). */
  plan: (input: PlanJobInput) => Promise<PlanAnswer>;
  lensJob: (request: LensJobRequest) => Promise<LensJob>;
  shapeJob: (request: ShapeJobRequest) => Promise<ShapeJob>;
  /** Told each plan with the clock of its Save, for the first forecast. */
  onPlan?: (
    input: PlanJobInput,
    answer: PlanAnswer,
    savedAt: number | null
  ) => void;
  /** Why this character is not this Script's to move: another one has it off its
   *  map. null when it is. */
  awayFor: (character: number) => string | null;
  /** Whether Windows is locked; null when it cannot be told. */
  isLocked: () => Promise<boolean | null>;
  keep: (summary: ResearchCycleSummary) => void;
};

/** Whether the Additive part moved so much that the plan may be another. */
const hasMoved = (planned: OutsideMultiplier, now: OutsideMultiplier) =>
  Math.abs(now.otherAdditive - planned.otherAdditive) >
  MOST_DRIFT * (100 + planned.otherAdditive);

/** Whether the plan says that the layout is as it should be. */
const hasNoMove = ({ lenses, shapes }: Verdicts): boolean =>
  [lenses, shapes].some(({ why }) => why.kind === "noMove") &&
  [lenses, shapes].every(({ due }) => due === false);

const JOB_NAMES: Record<ResearchJob, string> = {
  observations: "Observation trip",
  buy: "Grid squares",
  lenses: "Lenses",
  shapes: "Grid shapes",
};
const JOBS = Object.keys(JOB_NAMES) as ResearchJob[];

const MINUTE_MS = 60_000;
/** Without a Save that says where Research stands. */
const NO_SAVE_WAIT_MS = 5 * MINUTE_MS;
/** While another Script has the character: its next Run brings it back. */
const AWAY_WAIT_MS = 5 * MINUTE_MS;
/** At the start of the app, until the first Save of its own comes. */
const CACHED_WAIT_MS = MINUTE_MS;
/** A find on the last roll of the day shows in the next Save. */
const MAYBE_FOUND_WAIT_MS = CLOUD_WRITE_INTERVAL_MS + MINUTE_MS;
const OLD_SAVE = "the Save is from before the app started";
const NO_PLAN = "nothing could be planned";

/** What went wrong, or could not be told, and can be tried again. */
const failedWork = (why: string, mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why,
  mayTryAgain,
});

/** Points can come in while they are spent (square 50). */
const BUY_ROUNDS = 3;

/**
 * What comes before each Run of Auto (#457): `beforeMode` waits for a Save of
 * the restarted game and brings home a character that a cut-off Run left. When
 * either does not come about, Auto comes back for it like after any failure.
 */
export const beforeAuto = async (
  {
    auto,
    sessionId,
    log,
    now,
    keepWayHome,
  }: Pick<AutoDeps, "auto" | "sessionId" | "log" | "now"> & {
    /** The next Run brings the character home. */
    keepWayHome: () => void;
  },
  beforeMode: () => Promise<BackFromBefore | null>
): Promise<{ before: BackFromBefore } | AutoResult> => {
  auto.begin(sessionId);
  const comeBack = (at: number, failure: string): AutoResult => {
    keepWayHome();
    auto.ends(at, failure);
    return { nextRunAt: at, work: failedWork(failure) };
  };
  try {
    const before = await beforeMode();
    if (before === null) {
      return comeBack(
        now() + NO_SAVE_WAIT_MS,
        "no Save came since the game is back"
      );
    }
    if (before.broughtTo !== undefined) {
      auto.strand(null);
    }
    return { before };
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      auto.stoppedBeforeMode();
      auto.ends(null, null);
      throw error;
    }
    const minutes = auto.waitAfter(
      error instanceof FrozenFrames ? "frozen" : "failed"
    );
    log("info", `the way home is tried again in ${minutes} minutes`);
    return comeBack(now() + minutes * MINUTE_MS, errorMessage(error));
  }
};

export const runResearchAuto = async (deps: AutoDeps): Promise<AutoResult> => {
  const { log, now, memories, auto, switches } = deps;
  auto.begin(deps.sessionId);
  const comeBack = (
    at: number,
    work: WorkEnd,
    failure: string | null = null
  ): AutoResult => {
    auto.ends(at, failure);
    return { nextRunAt: at, work };
  };

  const research = researchNow(deps);
  if (typeof research === "string") {
    log("info", `nothing done: ${research}`);
    return comeBack(now() + NO_SAVE_WAIT_MS, failedWork(research));
  }
  const { character } = research;
  const savedNow = (): SavedAccount => ({
    character,
    clock: research.saved().clock,
    account: research.saved().account,
  });
  // A Save from the cache has no age, so it starts no measure of time.
  if (research.builtAt() > 0) {
    auto.watch(savedNow(), research.builtAt());
  }

  // The Lenses earn more each day, also when no Run reads the rate.
  const multiplierNow = memories.lenses.multiplier(
    character,
    research.account()
  );
  if (multiplierNow !== null) {
    auto.sawRates(
      {
        before: multiplierNow * lensSum(research.account()).value,
        after: null,
      },
      now()
    );
  }

  // ── What is due ──────────────────────────────────────────────────────────

  const rollsLeft = (): number | null =>
    memories.trips.rollsLeft(
      {
        left: research.saved().research.rollsLeft,
        receivedAt: research.builtAt(),
      },
      now()
    );
  const dueSave = (): DueSave => ({
    saved: { ...savedNow(), account: research.account() },
    shapes: research.layout().shapes,
    rollsLeft: rollsLeft(),
    secondsToReset: research.saved().research.secondsToReset,
    reach: reachOf(research.saved().research, research.saved().whereabouts),
    hiddenPoints: memories.buys.hidden(character),
  });
  const lastRuns = () => ({
    ...auto.lastRuns(character),
    // The trip's memory drops each at its reset.
    outOfView: memories.trips
      .trip(now())
      .notSeen.map((observation) => ({ observation, until: Infinity })),
  });
  const isFormulaOff = (): boolean => auto.state()?.formulaOff != null;
  const decide = (plan: DuePlan, onScreen = false): Verdicts =>
    decideDue({
      save: dueSave(),
      plan,
      // In town anyway, a layout is worth a move whenever the plan has one.
      lastRuns: onScreen ? { ...lastRuns(), plan: null } : lastRuns(),
      now: now(),
      switches,
      isFormulaOff: isFormulaOff(),
    });

  // ── The plan ─────────────────────────────────────────────────────────────

  let answer: PlanAnswer | "failed" | null = null;
  let plannedFor = "";
  let plannedWith: OutsideMultiplier | null = null;
  const outside = () => {
    const account = research.account();
    return outsideOf(
      account,
      memories.lenses.multiplier(character, account),
      memories.shapes.outside(character)
    );
  };
  /** What a plan rests on beside the layout, which it changes itself. */
  const basis = (): string => {
    const { squares, observations } = research.account();
    return JSON.stringify([
      research.builtAt(),
      outside().measured,
      memories.buys.hidden(character),
      squares.map(({ level }) => level),
      observations.map(({ found }) => found),
      isFormulaOff(),
    ]);
  };
  const makePlan = async (): Promise<PlanAnswer | "failed"> => {
    const of = basis();
    const { outside: multiplier, measured } = outside();
    if (
      answer !== null &&
      plannedFor === of &&
      plannedWith !== null &&
      !hasMoved(plannedWith, multiplier)
    ) {
      return answer;
    }
    const input: PlanJobInput = {
      account: research.account(),
      multiplier,
      additiveMeasured: measured,
      shapes: research.layout().shapes,
      leftToPlayer: {
        lenses: !switches.lenses || isFormulaOff(),
        shapes: !switches.shapes || isFormulaOff(),
      },
      hiddenPoints: memories.buys.hidden(character),
    };
    plannedFor = of;
    plannedWith = multiplier;
    try {
      const made = await deps.plan(input);
      answer = made;
      const { clock } = research.saved();
      deps.onPlan?.(input, made, clock === null ? null : clock * 1000);
      return made;
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        throw error;
      }
      log("warn", `no plan: ${errorMessage(error)}`);
      answer = "failed";
      return "failed";
    }
  };
  /** Decides with a plan only when it takes one. */
  const decideNow = async (onScreen = false): Promise<Verdicts> => {
    const verdicts = decide("pending", onScreen);
    return JOBS.some((job) => verdicts[job].why.kind === "planning")
      ? decide(await makePlan(), onScreen)
      : verdicts;
  };
  const isDue = (verdicts: Verdicts, jobs: readonly ResearchJob[]): boolean =>
    jobs.some((job) => verdicts[job].due === true);
  const AT_DESK = ["buy", "lenses", "shapes"] as const;
  /** A plan with nothing to move holds for a day like one carried out. */
  const holdPlan = (): void => {
    const of = layoutBasis(dueSave());
    if (of !== null && (switches.lenses || switches.shapes)) {
      auto.planned(character, { at: now(), basis: of });
    }
  };

  /** How a Run ended in which nothing went wrong. A job that the Save does not
   *  tell of was not done, whatever else was. */
  const workWithout = (
    by: Verdicts,
    jobs: readonly ResearchJob[],
    otherwise: WorkEnd
  ): WorkEnd => {
    const { secondsToReset } = research.saved().research;
    const isDayOver =
      secondsToReset !== null &&
      research.savedAt() + secondsToReset * 1000 <= now();
    const isOpen = (job: ResearchJob): boolean => {
      const { due, why } = by[job];
      return (
        (due === null && why.kind !== "planning") ||
        why.kind === "formulaOff" ||
        // What failed is not over with because its new try waits.
        (why.kind === "settled" && why.found === "contradicted") ||
        (isDayOver && why.kind === "noRoll")
      );
    };
    const open = jobs.filter(isOpen);
    const texts = open.map(
      (job) =>
        `${JOB_NAMES[job]}: ${by[job].why.kind === "noRoll" ? "the daily reset has passed, and the Save does not show the new rolls yet" : dueWords(by[job]).why}`
    );
    return open.length === 0
      ? otherwise
      : failedWork(
          texts.join("; "),
          // Only a new start of Research Auto clears that.
          open.some((job) => by[job].why.kind !== "formulaOff")
        );
  };
  const whyNotDue = (by: Verdicts): string =>
    JOBS.map((job) => `${JOB_NAMES[job]}: ${dueWords(by[job]).why}`).join("; ");

  const verdicts = await decideNow();
  const lookAgain = (): number =>
    nextLook({
      save: dueSave(),
      receivedAt: research.savedAt(),
      lastRuns: lastRuns(),
      now: now(),
    });
  const stranded = auto.stranded();
  /** An earlier Research Cycle failed at the desk: this one does its work. */
  const isUnfinished =
    auto.isUnfinished(character) && AT_DESK.some((job) => switches[job]);
  if (
    !isDue(verdicts, JOBS) &&
    !isUnfinished &&
    stranded?.character !== character
  ) {
    if (hasNoMove(verdicts)) {
      holdPlan();
    }
    const why = whyNotDue(verdicts);
    log("info", `nothing due: ${why}`);
    const isPlanLost = answer === "failed";
    if (!isPlanLost) {
      auto.wentWell();
    }
    return comeBack(
      isPlanLost ? now() + auto.waitAfter("failed") * MINUTE_MS : lookAgain(),
      isPlanLost
        ? failedWork(NO_PLAN)
        : research.builtAt() === 0
          ? failedWork(OLD_SAVE)
          : workWithout(verdicts, JOBS, { kind: "nothingDue", why }),
      isPlanLost ? NO_PLAN : null
    );
  }
  if (research.builtAt() === 0) {
    log("info", `${OLD_SAVE}: wait for one of now before anything is done`);
    return comeBack(now() + CACHED_WAIT_MS, failedWork(OLD_SAVE));
  }

  // With this character to bring back it goes first: the other Autos wait for
  // that, and all would wait for ever.
  const awayFor =
    stranded?.character === character ? null : deps.awayFor(character);
  if (awayFor !== null) {
    log("info", `nothing done: ${awayFor}`);
    return comeBack(
      now() + AWAY_WAIT_MS,
      { kind: "away", why: awayFor },
      awayFor
    );
  }

  // ── The Research Cycle ───────────────────────────────────────────────────

  if (isUnfinished) {
    log(
      "info",
      "the last Research Cycle did not finish its work at the desk: this one does it"
    );
  }
  const start = now();
  const startSave = savedNow();
  const startShapes = research.saved().shapes;
  const startRolls = rollsLeft();
  const failures = new Map<ResearchJob, unknown>();
  const failed = (job: ResearchJob, error: unknown): void => {
    failures.set(job, error);
    log("error", `${JOB_NAMES[job]} failed: ${errorMessage(error)}`);
  };
  /** Runs a job; its failure is noted, and the next one goes on. */
  const attempt = async (
    job: ResearchJob,
    work: () => Promise<void>
  ): Promise<void> => {
    auto.does(job);
    try {
      await work();
    } catch (error) {
      if (endsHere(error)) {
        throw error;
      }
      failed(job, error);
    }
  };

  const found: number[] = [];
  const bought: ResearchBuy[] = [];
  let rollsUsed = 0;
  let mayHaveFound = false;
  let lensesMoved = 0;
  let shapesMoved = 0;
  let rateBefore: number | null = null;
  let rateAfter: number | null = null;
  /** The rate right before the Lenses moved, and right after. */
  let lensRates: { before: number | null; after: number | null } = {
    before: null,
    after: null,
  };
  let left = (): string => "";
  let formulaOff: FormulaOff | null = null;
  const stopLayouts = (off: FormulaOff): void => {
    formulaOff = off;
    auto.stopLayouts(off);
  };
  const played = new Set<ResearchJob>();

  const rateOf = (total: Total): number | null =>
    total === "short" ? null : total;

  /** All that is done on the Research screen. */
  const atDesk = async ({ openResearch }: Away): Promise<void> => {
    auto.does("check");
    auto.setUnfinished(character);
    await openResearch();
    const check: ResearchCheck = createResearchCheck(deps, research, {
      reopen: openResearch,
      nothingDone: "nothing was bought or moved",
    });
    const first = await check.makeSure({ withPanels: true });
    rateBefore = rateAfter = rateOf(first.total);
    const multiplier = check.takeRate(first.total);

    /** Whether the screen is as it opens: with no Grid square selected, and
     *  not in the shapes mode, which hides the Research Points. */
    let isPlain = true;
    /** The total rate now, once it is sure where everything is. */
    const sureTotal = async (): Promise<Total> => {
      if (!isPlain) {
        await openResearch();
      }
      isPlain = false;
      const total =
        research.isSure() && research.lensesWaiting() === 0
          ? await check.readTotal(null)
          : (await check.makeSure({ withPanels: true })).total;
      check.takeRate(total);
      return total;
    };
    const lookAtRate = async (): Promise<void> => {
      const total = await check.readTotal(null);
      rateAfter = rateOf(total);
      if (research.isSure()) {
        check.takeRate(total);
      }
    };

    const shapeWork = (given?: unknown) => {
      const work = createShapeWork(
        { ...deps, plan: deps.shapeJob },
        research,
        check,
        given
      );
      left = work.left;
      return work;
    };
    if (
      switches.shapes &&
      !isFormulaOff() &&
      multiplier !== null &&
      !outside().measured &&
      research.layout().shapes.length > 0
    ) {
      isPlain = false;
      await attempt("shapes", () => shapeWork().measure(multiplier));
    }

    const placeLenses = async (): Promise<void> => {
      if ((await decideNow(true)).lenses.due !== true) {
        return;
      }
      played.add("lenses");
      await attempt("lenses", async () => {
        const total = await sureTotal();
        const made = await makePlan();
        if (made === "failed") {
          throw new Error("there is no plan for the Lenses");
        }
        if (made.invest.moves === 0) {
          return;
        }
        const work = createLensWork(
          { ...deps, plan: deps.lensJob },
          research,
          check,
          made.invest.lenses
        );
        ({ left } = work);
        try {
          const { off } = await work.place(total);
          if (off !== null) {
            stopLayouts(off);
          }
          await lookAtRate();
          lensRates = {
            before: lensRates.before ?? rateOf(total),
            after: rateAfter,
          };
        } finally {
          lensesMoved += work.moved();
        }
      });
    };

    const buySquares = async (): Promise<void> => {
      for (let round = 0; round < BUY_ROUNDS; round++) {
        if ((await decideNow(true)).buy.due !== true) {
          return;
        }
        played.add("buy");
        const before = bought.length;
        await attempt("buy", async () => {
          const total = await sureTotal();
          const made = await makePlan();
          if (made === "failed") {
            throw new Error("there is no list to buy");
          }
          if (made.buys.points === null) {
            throw new ScreenDisagrees(
              "the Research Points left do not read on the Research screen"
            );
          }
          const accountBefore = research.account();
          const work = createBuyWork(deps, research, openResearch);
          try {
            await work.buy(
              made.buys.buys.map(({ square, level }) => ({ square, level }))
            );
          } finally {
            bought.push(...work.bought());
          }
          await lookAtRate();
          // Two sums of the EXP squares give the Additive part (ADR 0051).
          const measured =
            outside().measured || total === "short" || rateAfter === null
              ? null
              : outsideFromRates(
                  { account: accountBefore, perHour: total },
                  { account: research.account(), perHour: rateAfter }
                );
          if (measured !== null) {
            memories.shapes.measured(character, measured, now());
            log("info", "the Additive part is measured by the buys");
          }
        });
        if (failures.has("buy") || bought.length === before) {
          return;
        }
      }
    };

    const placeShapes = async (): Promise<void> => {
      if ((await decideNow(true)).shapes.due !== true) {
        return;
      }
      played.add("shapes");
      await attempt("shapes", async () => {
        const total = await sureTotal();
        const made = await makePlan();
        if (made === "failed") {
          throw new Error("there is no plan for the Grid shapes");
        }
        if (made.shapes.moves.length === 0) {
          return;
        }
        const work = shapeWork(
          made.shapes.shapes.map(({ x, y }) => ({ x, y }))
        );
        try {
          const { off } = await work.place(total, false);
          if (off !== null) {
            stopLayouts(off);
          }
          await lookAtRate();
        } finally {
          shapesMoved += work.moved();
          work.logPresses();
        }
      });
    };

    // The game sells no Grid square before the first Lens lies (#366).
    if ((await decideNow(true)).buy.why.kind === "noLensPlaced") {
      await placeLenses();
    }
    await buySquares();
    await placeLenses();
    await placeShapes();
    // What failed other than by the screen's word is tried again soon.
    if (
      [...failures].every(
        ([job, error]) =>
          job === "observations" ||
          job === "buy" ||
          error instanceof ScreenDisagrees
      )
    ) {
      holdPlan();
    }
    auto.setUnfinished(null);
  };

  const trip = createTrip(deps, research);
  let goesOnTrip = verdicts.observations.due === true;
  let end: CycleEnd = "done";
  let why: string | null = null;
  let stop: unknown = null;
  try {
    if (goesOnTrip) {
      // The town comes after the trip, so its plan is made before it too.
      await decideNow(true);
      auto.does("observations");
      const reason = await trip.prepare();
      if (reason !== null) {
        goesOnTrip = false;
        log("info", `no trip: ${reason}`);
        if (memories.trips.openRoll() !== null) {
          failed("observations", new Error(reason));
        } else {
          played.add("observations");
        }
      }
    }
    const verdictsHere = goesOnTrip ? null : await decideNow();
    if (
      verdictsHere !== null &&
      !isDue(verdictsHere, AT_DESK) &&
      !isUnfinished &&
      !stranded
    ) {
      log("info", "the newer Save leaves nothing to do");
      if (hasNoMove(verdictsHere)) {
        holdPlan();
      }
      if (failures.size > 0) {
        const minutes = auto.waitAfter("failed");
        const failure = [...failures.values()]
          .map((error) => errorMessage(error))
          .join("; ");
        return comeBack(
          now() + minutes * MINUTE_MS,
          failedWork(failure),
          failure
        );
      }
      auto.wentWell();
      return comeBack(
        lookAgain(),
        workWithout(verdictsHere, JOBS, {
          kind: "nothingDue",
          why: whyNotDue(verdictsHere),
        })
      );
    }
    const stays = await goAway(
      deps,
      {
        character,
        whereabouts: () => research.saved().whereabouts,
        newerSave: (timeoutMs) => research.newer(0, timeoutMs),
        left: () => left(),
        stranded,
        onStranded: auto.strand,
      },
      async (away) => {
        // A Save that came while the map was made sure may say otherwise.
        if (goesOnTrip && trip.changed(away.map()) === null) {
          played.add("observations");
          await attempt("observations", async () => {
            const made = await trip.make(away);
            found.push(...made.found);
            rollsUsed = made.rolls;
            ({ mayHaveFound } = made);
            if (made.failed) {
              throw new Error(made.why);
            }
          });
        }
        // Off its map anyway: the layout is planned again, and its day starts
        // anew.
        const wentOut = played.has("observations");
        const verdictsNow = await decideNow(wentOut);
        if (isUnfinished || isDue(verdictsNow, AT_DESK)) {
          await atDesk(away);
        } else if (hasNoMove(verdictsNow)) {
          holdPlan();
        }
        auto.does("home");
      }
    );
    if (stays !== null) {
      log("warn", `nothing done: ${stays}`);
      const wait = auto.waitAfter("failed");
      return comeBack(now() + wait * MINUTE_MS, failedWork(stays), stays);
    }
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      end = "stopped";
      stop = error;
      auto.forgetStranded();
    } else {
      end = error instanceof FrozenFrames ? "frozen" : "failed";
      why = errorMessage(error);
      if (end === "failed") {
        log("error", `the Research Cycle failed: ${why}`);
      }
    }
  }

  // ── What it leaves ───────────────────────────────────────────────────────

  if (failures.size > 0) {
    end = end === "done" ? "failed" : end;
    why = [
      ...[...failures].map(
        ([job, error]) => `${JOB_NAMES[job]}: ${errorMessage(error)}`
      ),
      ...(why === null ? [] : [why]),
    ].join("; ");
  }
  auto.sawRates(
    lensRates.after === null ? { before: rateAfter, after: null } : lensRates,
    now()
  );
  if (end === "done" || end === "failed") {
    // Only another Save makes these worth a new try.
    const still = decide("pending");
    for (const job of JOBS) {
      const isContradicted = failures.get(job) instanceof ScreenDisagrees;
      const isIdle =
        played.has(job) &&
        !failures.has(job) &&
        // Without a plan at hand the buys do not say.
        (still[job].due === true || (job === "buy" && bought.length === 0)) &&
        !mayHaveFound;
      if (isContradicted || isIdle) {
        auto.settled(
          character,
          job,
          settle(job, {
            found: isContradicted ? "contradicted" : "nothing",
            save: dueSave(),
            plan: auto.lastRuns(character).plan,
            now: now(),
          })
        );
      }
    }
  }
  const { outside: split, measured } = outside();
  const summary: ResearchCycleSummary = {
    start,
    end: now(),
    rollsUsed,
    found,
    bought,
    lensesMoved,
    shapesMoved,
    rateBefore,
    rateAfter,
    ended: end,
    why,
    saved: startSave,
    shapes: startShapes,
    rollsLeft: startRolls,
    multiplier: memories.lenses.multiplier(character, research.account()),
    outside: measured ? split : null,
    paid: auto.takePaid(),
    formulaOff,
    isLocked: stop === null ? await deps.isLocked().catch(() => null) : null,
    investment: auto.state()?.investment ?? null,
  };
  deps.keep(summary);
  if (stop !== null) {
    auto.ends(null, null);
    throw stop;
  }
  if (end !== "done") {
    const minutes = auto.waitAfter(end === "frozen" ? "frozen" : "failed");
    log("info", `the Research Cycle ended early: again in ${minutes} minutes`);
    return comeBack(now() + minutes * MINUTE_MS, failedWork(why ?? end), why);
  }
  auto.wentWell();
  log(
    "info",
    `the Research Cycle is over: ${rollsUsed} rolls used, ${found.length} found, ${bought.length} bought, ${lensesMoved} Lenses and ${shapesMoved} Grid shapes moved`
  );
  return comeBack(
    mayHaveFound
      ? Math.min(lookAgain(), now() + MAYBE_FOUND_WAIT_MS)
      : lookAgain(),
    formulaOff !== null
      ? failedWork(
          dueWords({ due: false, why: { kind: "formulaOff" } }).why,
          false
        )
      : (answer as PlanAnswer | "failed" | null) === "failed"
        ? failedWork(NO_PLAN)
        : workWithout(
            decide("pending"),
            JOBS.filter((job) => !played.has(job)),
            { kind: "done" }
          )
  );
};
