// Plays Lens drags on the open Research screen and checks each on the panel
// of its Observation (#411). The game can lose a drag (#292), and it can lose
// only its end: then the Lens is off its place and not at its target, and is
// dropped again from where it can lie (#757, ADR 0112).

import {
  agrees,
  type CheckedStep,
  type Line,
  type LineCheck,
  type RateBasis,
  type TellingLine,
  tellingLine,
} from "../../../../shared/research/lens-job";
import {
  dropPoint,
  emptyPoint,
  grabPoint,
  isOnLensPanel,
  lensAt,
  middleOf,
  observationPoint,
  othersUnder,
  placesAfterLoss,
  played,
  pressPoints,
  type Taken,
  withPlaces,
} from "../../../../shared/research/lens-moves";
import { OBSERVATIONS } from "../../../../shared/research/tables";
import type { Lens } from "../../../../types/research";
import type { Game, Point } from "../../../game/game";
import type { AwayLog } from "../../_shared/away/away";
import type { KeepFrame } from "../../_shared/frame-keeper";
import { type LineRead, type RateLine, readLine } from "./research-screen";

export type PlayerDeps = {
  game: Game;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  keepFrame: KeepFrame;
};

const CLICK_SETTLE_MS = 300;
const POLL_MS = 150;
/** How long a line may take to say what is expected. */
const LINE_SHOWS_MS = 1500;
/** A drag that did nothing, from an Observation, is sent once more. */
const DRAGS = 2;
/** The game drops a Lens by where the mouse is when it gets to the release
 *  (game code), so the mouse stays there past most stalls (#292, #757). */
const DROP_SETTLE_MS = 300;
/** How often a Lens on no Observation is dragged from each place it can lie at,
 *  and from all of them. */
const DROPS = 2;
const MOST_DROPS = 8;
/** Points tried for a press before the thread is given back (ADR 0014). */
const POINTS_IN_ONE_GO = 4;

const TOTAL: Line = { line: "total", observation: null };

const nameOf = (observation: number): string =>
  OBSERVATIONS[observation]?.name ?? `Observation ${observation + 1}`;

export const KIND_NAMES = {
  magnifyingGlass: "Magnifying Glass",
  opticalMonocle: "Optical Monocle",
  kaleidoscope: "Kaleidoscope",
} as const;

export const placeOf = (observation: number | null): string =>
  observation === null ? "the clipboard" : nameOf(observation);

export const stepText = ({ kind, from, to }: CheckedStep): string =>
  `${KIND_NAMES[kind]} from ${placeOf(from)} to ${placeOf(to)}`;

const LINE_TEXT: Record<RateLine, string> = {
  total: "the total rate",
  research: "the Research rate",
  insight: "the Insight rate",
};

export const lineText = ({ line, observation }: Line): string =>
  observation === null
    ? LINE_TEXT[line]
    : `${LINE_TEXT[line]} of ${nameOf(observation)}`;

export const pointText = ({ x, y }: Point): string =>
  `${Math.round(x)}, ${Math.round(y)}`;

export const digits = (value: number | null): string =>
  value === null ? "no number" : value.toLocaleString("en-US");

/** The hard rule (ADR 0112): what the Lens job presses, drops or points at lies
 *  on the Lens panel, or it is not sent. */
const onPanel = (at: Point, what: string): Point => {
  if (!isOnLensPanel(at)) {
    throw new Error(
      `${what} at ${pointText(at)} is outside the Lens panel, so it is not sent`
    );
  }
  return at;
};

export type RateRead = LineRead & {
  /** Mouse moves sent to the Observation. */
  moves: number;
};

/** Puts the mouse on an Observation, or off all of them, and reads a line
 *  until it is `expected` or its time is over. The game can take none of the
 *  first moves, and then no wait shows the line: a move goes with each look
 *  (#817). */
export const readRate = async (
  { game, wait, log }: Pick<PlayerDeps, "game" | "wait" | "log">,
  { line, observation }: Line,
  expected: number | null,
  /** The Lenses at every place they can lie: no click is on one. */
  lying: readonly Lens[]
): Promise<RateRead> => {
  // The game takes a mouse move only after a click (#394).
  await game.click(onPanel(emptyPoint(lying), "a click for the total rate"));
  await wait(CLICK_SETTLE_MS);
  let moves = 0;
  const move = async (): Promise<void> => {
    if (observation === null) {
      return;
    }
    const { x, y } = observationPoint(observation);
    const by = moves % 2 === 0 ? 1 : 0;
    await game.hover(onPanel({ x: x - by, y: y - by }, "a mouse move"));
    moves++;
  };
  if (observation !== null) {
    // Two Observations can give the same rate, and in a stall the panel of the
    // one before stays up: only the total rate says that it went (ADR 0114).
    for (let looks = 1, waited = 0; ; looks++, waited += POLL_MS) {
      const total = await readLine(game, "total");
      if (total.value !== null || total.short) {
        break;
      }
      if (waited >= LINE_SHOWS_MS) {
        log(
          "info",
          `${lineText({ line, observation })} is not read: after ${looks} looks the total rate does not show, so an older panel may still be up`
        );
        return { ...total, moves };
      }
      await wait(POLL_MS);
    }
    // The game goes by the move before the last one, and a second move to the
    // same point does not count: one move alone opened the panel 2 times of
    // 24, with one a pixel beside it first 72 of 72 (seen live, 2026-12-23).
    await move();
    await move();
  }
  for (let waited = 0; ; waited += POLL_MS) {
    const read = await readLine(game, line);
    const isIt =
      read.value !== null &&
      (expected === null || agrees(read.value, expected));
    if (isIt || waited >= LINE_SHOWS_MS) {
      return { ...read, moves };
    }
    await move();
    await wait(POLL_MS);
  }
};

/** What the lines say of a drag. */
type Outcome =
  | "arrived"
  /** The Lens is where it was. */
  | "unchanged"
  /** It did not arrive, and no line tells whether it left its Observation. */
  | "unclear"
  /** It is off its place and not at its target. */
  | "gone"
  /** A line says something else, or does not read. */
  | "differs"
  /** No line could tell. */
  | "untold";

/** With the line that said so, in plain words; "" when none did. */
type Told = { outcome: Outcome; line: string };

export type StepResult =
  | { ok: true; lenses: Lens[]; told: boolean }
  | StepFailure;

export type StepFailure = {
  ok: false;
  reason: string;
  /** The Lenses as they most likely are. */
  lenses: Lens[];
  /** The Lenses should the drag have worked all the same. */
  expected: Lens[];
  /** Every Frame since the drag was byte-identical to the one before. */
  sameFrames: boolean;
};

/** The Lenses with that one at `to`. */
const placed = (
  lenses: readonly Lens[],
  slot: number,
  to: number | null
): Lens[] => {
  const { kind, observation: from } = lenses[slot]!;
  return played(lenses, { slot, kind: kind!, from, to });
};

/** What lies on each Observation: two Lenses of a kind are alike. */
const layoutOf = (lenses: readonly Lens[]): string =>
  lenses
    .map(({ kind, observation }) => `${kind} ${observation}`)
    .sort()
    .join();
const isAlike = (a: readonly Lens[], b: readonly Lens[]): boolean =>
  layoutOf(a) === layoutOf(b);

/** The Lenses on no Observation, each place once. */
const looseOf = (lenses: readonly Lens[]): Lens[] => [
  ...new Map(
    lenses
      .filter(({ observation }) => observation === null)
      .map((lens) => [spotText(lens), lens])
  ).values(),
];

const spotText = ({ observation, x, y }: Lens): string =>
  observation === null ? `${x}, ${y}` : `on ${observation}`;

export const createPlayer = (
  deps: PlayerDeps,
  /** Called before each drag, `sure` false, and once it is known what it did. */
  onDrag: (lenses: Lens[], sure: boolean) => void
) => {
  const { game, log, wait, keepFrame } = deps;
  /** Where else a Lens can be than where it is taken to be, by its slot: a drop
   *  on the clipboard that was lost shows nowhere, and neither does a move no
   *  line could tell. */
  const elsewhere = new Map<number, Lens[]>();
  const canBeAt = (slot: number, spots: readonly Lens[]): void => {
    elsewhere.set(slot, [
      ...new Map(spots.map((spot) => [spotText(spot), spot])).values(),
    ]);
  };
  /** Slots of the Lenses whose last move no line could tell. */
  const untold = new Set<number>();
  /** The Lens dropped last: it is drawn larger for a while. */
  let justDropped: number | null = null;
  /** After a move the lines told. A Lens that can lie elsewhere keeps the places
   *  unsure: a Run that is stopped here would leave the next one without this
   *  list. */
  const known = (lenses: Lens[]): void =>
    onDrag(
      lenses,
      [...elsewhere.values()].every((spots) => spots.length === 0)
    );
  let basis: RateBasis | null = null;

  const play = async (
    lenses: Lens[],
    step: CheckedStep
  ): Promise<StepResult> => {
    const { slot, arrives, leaves } = step;
    const after = played(lenses, step);
    const text = stepText(step);
    const name = `the ${KIND_NAMES[step.kind]}`;
    const drop = dropPoint(lenses, step);
    const frames = new Set<string | undefined>();
    /** Where the Lens can lie, by every press sent; the likeliest first. */
    let places = withPlaces(
      [lenses],
      (elsewhere.get(slot) ?? []).map((spot) =>
        lenses.map((lens, i) => (i === slot ? spot : lens))
      ),
      slot
    );
    /** Everything a click must keep off: also where the last drag can have left
     *  a Lens. */
    let lying: Lens[] = looseOf([
      ...places.flat(),
      ...[...elsewhere.values()].flat(),
    ]);

    const read = async (line: Line, expected: number | null) => {
      const { value, frame } = await readRate(deps, line, expected, lying);
      frames.add(frame);
      return value;
    };

    /** `isOff`: the Lens lies on no Observation already. */
    const tell = async (isOff: boolean): Promise<Told> => {
      if (arrives === null) {
        return { outcome: "untold", line: "" };
      }
      const was = isOff ? arrives.gone : arrives.before;
      const value = await read(arrives, arrives.after);
      if (value !== null && agrees(value, arrives.after)) {
        return { outcome: "arrived", line: "" };
      }
      const line = `${lineText(arrives)} still reads ${digits(value)}, and would read ${digits(arrives.after)} with it there`;
      const changed = (
        check: LineCheck,
        was: number,
        now: number | null
      ): Told => ({
        outcome: now !== null && agrees(now, check.gone) ? "gone" : "differs",
        line:
          now === null
            ? `${lineText(check)} does not read, and was ${digits(was)}`
            : `${lineText(check)} went from ${digits(was)} to ${digits(now)}`,
      });
      if (value === null || !agrees(value, was)) {
        return changed(arrives, was, value);
      }
      if (isOff) {
        return { outcome: "unchanged", line };
      }
      if (leaves === null) {
        return { outcome: "unclear", line };
      }
      const left = await read(leaves, leaves.before);
      return left !== null && agrees(left, leaves.before)
        ? { outcome: "unchanged", line }
        : changed(leaves, leaves.before, left);
    };

    /** `now`: the places it can lie at, the likeliest first. */
    const fail = (reason: string, now: readonly Lens[][]): StepFailure => {
      const [likeliest = lenses, ...others] = now;
      canBeAt(
        slot,
        others.map((place) => place[slot]!)
      );
      return {
        ok: false,
        reason,
        lenses: likeliest,
        expected: after,
        sameFrames: frames.size === 1 && !frames.has(undefined),
      };
    };
    const done = (
      outcome: Outcome,
      /** Where it can lie should the drop have been lost. */
      lost: readonly Lens[][]
    ): StepResult => {
      const isTold = outcome === "arrived";
      const others = isTold
        ? step.to === null
          ? lost
          : []
        : [...lost, ...places];
      canBeAt(
        slot,
        others.map((place) => place[slot]!)
      );
      if (isTold) {
        untold.delete(slot);
        known(after);
      } else {
        untold.add(slot);
        onDrag(after, false);
      }
      return { ok: true, lenses: after, told: isTold };
    };

    // ── A press that another Lens may be in the way of ──────────────────────
    type Other = {
      slot: number;
      /** The Lenses before the press. */
      way: Lens[];
      /** And after it, should it have taken that Lens. */
      afterIt: Lens[][];
    };
    /** The Lenses that a press can take in place of the one meant. */
    const othersOf = (at: Point, all: readonly Taken[]): Other[] => {
      const known = new Set<string>();
      return all.flatMap(({ slot: taken, way }): Other[] => {
        if (way[taken]!.kind === null) {
          return [];
        }
        const key = [taken, spotText(way[taken]!), layoutOf(way)].join();
        if (known.has(key)) {
          return [];
        }
        known.add(key);
        return [
          {
            slot: taken,
            way,
            afterIt: [
              placed(way, taken, step.to),
              ...placesAfterLoss([way], taken, at, drop),
            ],
          },
        ];
      });
    };
    const told = new Map<string, TellingLine | null>();
    /** The line that tells the Lenses as `good` from `bad`. */
    const apart = (
      good: Lens[],
      bad: Lens[],
      other: Other
    ): TellingLine | null => {
      const key = `${layoutOf(good)} to ${layoutOf(bad)}`;
      let line = told.get(key);
      if (line === undefined) {
        line = lineApart(good, bad, other);
        told.set(key, line);
      }
      return line;
    };
    const lineApart = (good: Lens[], bad: Lens[], other: Other) =>
      basis === null || arrives === null
        ? null
        : tellingLine(basis, good, bad, arrives, [
            { kind: step.kind, observation: step.to },
            { kind: step.kind, observation: step.from },
            {
              kind: other.way[other.slot]!.kind!,
              observation: other.way[other.slot]!.observation,
            },
            { kind: other.way[other.slot]!.kind!, observation: step.to },
          ]);
    /** Whether the Save tells: an alike Lens went where one like it is wanted,
     *  and the job ends with a look in the Save, for a move no line told. */
    const isForSave = (other: Other): boolean =>
      other.way[other.slot]!.kind === step.kind &&
      (arrives === null || untold.has(other.slot));
    /** Whether a line, or the Save, tells an arrival from another Lens taken;
     *  when an alike one went and this one lies loose, it is all the same. */
    const isSeen = async (other: Other): Promise<boolean> => {
      if (isForSave(other)) {
        return true;
      }
      const good = placed(other.way, slot, step.to);
      for (const bad of other.afterIt) {
        await rest();
        if (!isAlike(good, bad) && apart(good, bad, other) === null) {
          return false;
        }
      }
      return true;
    };
    /** Whether no other Lens was taken, by the lines, after a drag that says it
     *  arrived or did nothing. */
    const isAlone = async (
      others: readonly Other[],
      hasArrived: boolean,
      /** What the line said that told what the drag did. */
      said: number | undefined
    ): Promise<boolean> => {
      const known = new Set<string>();
      for (const other of others) {
        await rest();
        const good = hasArrived ? placed(other.way, slot, step.to) : other.way;
        for (const bad of other.afterIt) {
          await rest();
          if (isAlike(good, bad)) {
            continue;
          }
          const line = apart(good, bad, other);
          if (line === null) {
            if (hasArrived && isForSave(other)) {
              continue;
            }
            log("warn", "no line tells whether another Lens was taken");
            return false;
          }
          const key = `${lineText(line)} ${line.value}`;
          // The line that said what the drag did can have said this too.
          const isRead =
            line.line === arrives?.line &&
            line.observation === arrives.observation &&
            said !== undefined &&
            agrees(said, line.value);
          if (isRead || known.has(key)) {
            continue;
          }
          known.add(key);
          const value = await read(line, line.value);
          if (value === null || !agrees(value, line.value)) {
            await keepFrame("lens-another-taken");
            log(
              "warn",
              `another Lens may have been taken: ${lineText(line)} reads ${digits(value)}, and would read ${digits(line.value)}`
            );
            return false;
          }
        }
      }
      return true;
    };

    /** Gives the thread back between the Lenses that are worked out: together
     *  they can take too long (ADR 0014). No button is held here. */
    const rest = (): Promise<void> => wait(0);

    /** The first point where a press takes no other Lens; null for none. */
    const sureOn = async (
      place: Lens[],
      under: (at: Point) => Taken[]
    ): Promise<Point | null> => {
      for (const [i, at] of pressPoints(place, slot).entries()) {
        if (i % POINTS_IN_ONE_GO === POINTS_IN_ONE_GO - 1) {
          await rest();
        }
        if (under(at).length === 0) {
          return at;
        }
      }
      return null;
    };

    type Press = { start: Point; others: Other[] };
    /** The press that takes it from one of the places; why there is none. */
    const pressOn = async (place: Lens[]): Promise<Press | string> => {
      const unseen = "a press there could take another Lens unseen";
      const spots = [...elsewhere].flatMap(([other, all]) =>
        all.map((lens) => ({ slot: other, lens }))
      );
      const under = othersUnder(places, slot, spots, justDropped);
      const sure = await sureOn(place, under);
      if (sure !== null) {
        return { start: sure, others: [] };
      }
      await rest();
      // Still as far as can be from one that was just dropped.
      const isOther = justDropped !== null && justDropped !== slot;
      const start =
        (isOther && (await sureOn(place, othersUnder(places, slot, spots)))) ||
        grabPoint(place, slot);
      if (start === null) {
        return isOnLensPanel(middleOf(place, slot))
          ? "another Lens lies over it"
          : "that is outside the Lens panel";
      }
      const others = othersOf(start, under(start));
      // Where this Lens may not lie there, the press must not bring one of
      // another kind for certain.
      const isAlikeOnly = places.every((one) => {
        const taken = lensAt(one, start);
        return taken === null || one[taken]!.kind === step.kind;
      });
      if (!isAlikeOnly) {
        return unseen;
      }
      /** Lenses of a kind that lie alike are told by the same lines. */
      const checked = new Set<string>();
      for (const other of others) {
        const its = layoutOf([other.way[other.slot]!]);
        const key = `${its} of ${layoutOf(other.way)}, ${other.afterIt.length}, ${isForSave(other)}`;
        if (!checked.has(key) && !(await isSeen(other))) {
          return unseen;
        }
        checked.add(key);
      }
      return { start, others };
    };

    /** The one way a Lens drag is sent. */
    const drag = async (
      { start, others }: Press,
      isOff: boolean
    ): Promise<Told & { lost: Lens[][] }> => {
      onPanel(start, "the press of a Lens drag");
      onPanel(drop, "the drop of a Lens drag");
      const lost = placesAfterLoss(places, slot, start, drop);
      lying = looseOf([
        ...lying,
        ...after,
        ...lost.flat(),
        ...others.flatMap(({ afterIt }) => afterIt.flat()),
      ]);
      onDrag(lenses, false);
      justDropped = slot;
      await game.drag(start, drop, { instant: true });
      await wait(DROP_SETTLE_MS);
      let told = await tell(isOff);
      if (
        (told.outcome === "arrived" || told.outcome === "unchanged") &&
        !(await isAlone(
          others,
          told.outcome === "arrived",
          told.outcome === "arrived"
            ? arrives?.after
            : isOff
              ? arrives?.gone
              : arrives?.before
        ))
      ) {
        told = { outcome: "differs", line: "another Lens may have moved" };
      }
      const { outcome } = told;
      // Where the press can have put the others, but where a line said not.
      for (const other of others) {
        const spots = [other.way, ...other.afterIt].map(
          (way) => way[other.slot]!
        );
        const isKnown = outcome === "arrived" || outcome === "unchanged";
        if (isKnown && spots[0]!.observation !== null) {
          continue;
        }
        canBeAt(other.slot, [
          ...(elsewhere.get(other.slot) ?? []),
          ...(isKnown
            ? spots.filter(({ observation }) => observation === null)
            : spots),
          // An alike one may have gone in place of this one, also when no line
          // could tell.
          ...((outcome === "arrived" || outcome === "untold") &&
          step.from === null &&
          other.way[other.slot]!.kind === step.kind
            ? places.map((place) => place[slot]!)
            : []),
        ]);
      }
      if (outcome !== "arrived" && outcome !== "untold") {
        await keepFrame(`lens-${outcome}`);
      }
      return { ...told, lost };
    };

    /** The Lens is on no Observation: drags it to its target from where it can
     *  lie. */
    const placeLoose = async (what: string): Promise<StepResult> => {
      places = places.filter((place) => place[slot]!.observation === null);
      /** Presses sent that would have taken it from there. */
      const tried = new Map<Lens[], number>();
      const triesAt = (place: Lens[]): number => tried.get(place) ?? 0;
      const refused = new Set<Lens[]>();
      let reason = what;
      for (let presses = 0; presses < MOST_DROPS;) {
        const [place] = places
          .filter((one) => !refused.has(one) && triesAt(one) < DROPS)
          .sort((a, b) => triesAt(a) - triesAt(b));
        if (place === undefined) {
          break;
        }
        await rest();
        const press = await pressOn(place);
        if (typeof press === "string") {
          refused.add(place);
          const at = pointText(middleOf(place, slot));
          log("warn", `${name} is not taken from ${at}: ${press}`);
          reason ||= `no press takes the Lens of the ${text}, at ${at}: ${press}`;
          continue;
        }
        presses++;
        // The first press goes where the Lens most likely lies, and once more
        // before any other place is searched.
        for (const one of presses === 1 && what === "" ? [] : places) {
          if (lensAt(one, press.start) === slot) {
            tried.set(one, triesAt(one) + 1);
          }
        }
        const { outcome, line, lost } = await drag(press, true);
        if (outcome === "arrived" || outcome === "untold") {
          return done(outcome, lost);
        }
        if (outcome !== "unchanged") {
          return fail(`what became of the ${text} is not clear (${line})`, [
            ...places,
            after,
            ...lost,
          ]);
        }
        reason = `the ${text} did not arrive (${line})`;
        log("warn", `${reason}: drop it again from where it can lie`);
        // A drop lost again leaves it at yet another place.
        places = withPlaces(places, lost, slot);
      }
      return fail(reason, places);
    };

    frames.add((await readRate(deps, TOTAL, null, lying)).frame);
    if (step.from === null) {
      return placeLoose("");
    }
    for (let drags = 1; ; drags++) {
      const press = await pressOn(lenses);
      if (typeof press === "string") {
        const at = pointText(middleOf(lenses, slot));
        log("warn", `the ${text} is not sent, from ${at}: ${press}`);
        return fail(
          `no press takes the Lens of the ${text}, at ${at}: ${press}`,
          places
        );
      }
      const { outcome, line, lost } = await drag(press, false);
      if (outcome === "arrived" || outcome === "untold") {
        return done(outcome, lost);
      }
      if (outcome === "gone") {
        const what = `${name} left ${placeOf(step.from)} and did not arrive on ${placeOf(step.to)} (${line})`;
        log("warn", `${what}: drop it again from where it can lie`);
        places = withPlaces(lost, places, slot);
        return placeLoose(what);
      }
      if (outcome === "unclear") {
        // Another Lens can lie at its place, so a second press could take that
        // one, and no line would say so.
        return fail(
          `cannot tell whether ${name} left ${placeOf(step.from)} (${line})`,
          [lenses, ...lost]
        );
      }
      if (outcome === "differs") {
        return fail(`what became of the ${text} is not clear (${line})`, [
          lenses,
          after,
          ...lost,
        ]);
      }
      // It is still on its Observation.
      known(lenses);
      if (drags === DRAGS) {
        return fail(
          `the game took none of ${DRAGS} drags of the ${text} (${line})`,
          [lenses]
        );
      }
      log("warn", `the drag of the ${text} did nothing (${line}): once more`);
    }
  };

  return {
    play,
    /** Reads a line with the Lenses as they are believed to be. */
    readLine: async (
      line: TellingLine,
      lenses: readonly Lens[]
    ): Promise<RateRead> => {
      const lying = looseOf([...lenses, ...[...elsewhere.values()].flat()]);
      return readRate(deps, line, line.value, lying);
    },
    /** Begins a plan: a newer Save said where the Lenses are. */
    begin: (now: RateBasis): void => {
      basis = now;
      elsewhere.clear();
      untold.clear();
      justDropped = null;
    },
    /** A newer Save shows the moves no line could tell: the plan goes on from
     *  the Lenses as it has them, so none can lie elsewhere. */
    sawMoves: (): void => {
      untold.clear();
      elsewhere.clear();
      justDropped = null;
    },
    /** The ways the Lenses can lie that a line can tell apart: a line must hold
     *  in all of them. */
    ways: (lenses: Lens[]): Lens[][] => [
      ...new Map(
        [
          lenses,
          ...[...elsewhere].flatMap(([slot, spots]) =>
            spots.map((spot) =>
              lenses.map((lens, i) => (i === slot ? spot : lens))
            )
          ),
        ].map((way) => [layoutOf(way), way])
      ).values(),
    ],
  };
};
