import { type ReactNode, useMemo } from "react";
import { Alert } from "@/components/terminal/alert";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import { notateNumber } from "@/lib/notateNumber";
import { OPPONENTS } from "@/shared/minehead/tables";
import { SQUARES, squareAt } from "@/shared/research/tables";
import type { MineheadState } from "@/types/scripts";
import type { BuyProps } from "./buy-action";
import { Cuts } from "./cuts";
import { Doublers } from "./doublers";
import { DueSummary, DueWhy } from "./due-now";
import type { MineheadGlance, OpponentGlance } from "./glance";
import { Jobs, JobSwitch, type SwitchProps } from "./jobs";
import { type Chances, type Part, planningFor } from "./plan-keeper";
import {
  chanceIn,
  chanceText,
  fallsText,
  GAME_OPEN,
  NO_BASE_DAMAGE,
  NOT_MEASURED,
  PLANNING,
} from "./plan-words";
import { type Seen, withSeen } from "./seen";
import { Upgrades } from "./upgrades";
import { type GlanceState, useGlance } from "./use-glance";
import { duePlanOf, planAskOf, type ShownPlan, usePlan } from "./use-plan";
import {
  chargesText,
  HP_ASSUMED,
  hpText,
  resetText,
  triesText,
  UNKNOWN,
} from "./words";

const NextOpponent = ({ next }: { next: OpponentGlance }) => (
  <div>
    <div className="text-[10px] text-text-muted">
      next Opponent, {next.place} of {OPPONENTS.length}
    </div>
    <div className="text-[16px] text-foreground">{next.name}</div>
    <div className="text-[11px] text-text-dim">
      {hpText(next)} · {chargesText(next.depthCharges)} ·{" "}
      {next.reward === null ? (
        "no reward in the game yet"
      ) : (
        <>
          gives <span className="text-amber">{next.reward}</span>
        </>
      )}
    </div>
    {next.hpAssumed && (
      <div className="text-[10px] text-text-muted">{HP_ASSUMED}</div>
    )}
  </div>
);

const Tile = ({
  name,
  label,
  value,
  note,
}: {
  name: string;
  label: string;
  value: string;
  note?: string;
}) => (
  <section
    className="rounded-[4px] border border-border-soft bg-panel-2 px-2.5 py-1.5"
    data-tile={name}
  >
    <div className="text-[10px] text-text-dim">{label}</div>
    <div className="text-[15px] font-medium text-foreground">{value}</div>
    {note && <div className="text-[10px] text-text-dim">{note}</div>}
  </section>
);

/** The two tiles of what the base damage decides. */
const ChanceTiles = ({
  glance: { triesLeft, triesADay },
  chance,
}: {
  glance: MineheadGlance;
  chance: Part<Chances>;
}) => {
  if (chance.kind !== "ready") {
    const [value, note] = {
      planning: [PLANNING, undefined],
      notMeasured: [NOT_MEASURED, NO_BASE_DAMAGE],
      unavailable: [UNKNOWN, undefined],
      failed: [UNKNOWN, undefined],
    }[chance.kind];
    return (
      <>
        <Tile label="chance to win" name="chance" note={note} value={value!} />
        <Tile label="when it falls" name="falls" value={value!} />
      </>
    );
  }
  const { now, after } = chance.answer;
  const [before, then] = [chanceText(now.chance), chanceText(after.chance)];
  const today =
    triesLeft !== null && triesLeft > 0
      ? `${chanceText(chanceIn(after, triesLeft))} to beat it today; `
      : "";
  return (
    <>
      <Tile
        label="chance to win one game"
        name="chance"
        note={`${today}with the list to buy bought, modelled`}
        value={before === then ? then : `${before} → ${then}`}
      />
      <Tile
        label="when it falls"
        name="falls"
        note="as likely as not, with nothing bought later, modelled"
        value={triesADay === null ? UNKNOWN : fallsText(after, triesADay)}
      />
    </>
  );
};

const Head = ({
  seen: { glance, perHour, rateFrom, measuredAt, triesSeenAt },
  newer,
  chance,
}: {
  seen: Seen;
  newer: boolean;
  chance: Part<Chances>;
}) => {
  const { next, mineCurrency } = glance;
  const age = useTickingAge(glance.savedAt);
  const sinceReset = useTickingAge(glance.resetAt);
  const measuredAge = useTickingAge(measuredAt);
  const triesAge = useTickingAge(triesSeenAt);
  return (
    <section className="flex flex-col gap-3 rounded-[5px] border border-border bg-panel p-3 font-mono">
      {next === null && (
        <div className="text-[14px] text-foreground">
          The Save does not say which Opponent is next
        </div>
      )}
      {next === "all-beaten" && (
        <div className="text-[14px] text-foreground">
          All {OPPONENTS.length} Opponents are beaten
        </div>
      )}
      {next !== null && next !== "all-beaten" && <NextOpponent next={next} />}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {next !== "all-beaten" && (
          <ChanceTiles chance={chance} glance={glance} />
        )}
        <Tile
          label="daily tries left"
          name="tries"
          note={[
            ...(triesAge === null
              ? []
              : [`seen in the game ${fmtAge(Math.max(0, triesAge))}`]),
            resetText(sinceReset === null ? null : -sinceReset),
          ].join("; ")}
          value={triesText(glance.triesLeft, glance.triesADay)}
        />
        <Tile
          label="Mine Currency"
          name="currency"
          note={
            perHour === null
              ? undefined
              : `about ${notateNumber(perHour)} an hour ${GAME_OPEN}, ${rateFrom === "game" ? "as the game showed it" : "from two Saves"}`
          }
          value={mineCurrency === null ? UNKNOWN : notateNumber(mineCurrency)}
        />
      </div>
      <div className="text-[10.5px] text-text-dim">
        {age === null
          ? "as of the Save, age unknown"
          : `as of the Save, written ${fmtAge(Math.max(0, age))} by the game's clock`}
        {newer && " · reading a newer one…"}
        {measuredAge !== null &&
          ` · base damage read in the game ${fmtAge(Math.max(0, measuredAge))}`}
      </div>
    </section>
  );
};

/** The Grid square that opens Minehead. */
const OPENS = 129;
const LOCKED = `Minehead is not open yet: it opens with the first level of Grid square ${squareAt(OPENS)}, ${SQUARES.get(OPENS)!.name}, of Research`;

const MESSAGES: Record<Exclude<GlanceState["kind"], "ready">, string> = {
  "no-save": "no Save yet: sign in to sync one",
  reading: "reading Minehead from the Save…",
  failed: "Minehead could not be read from this Save",
  "no-minehead": "this Save holds no Minehead",
};

/** What the app knows beside the Save. */
type FromGame = Partial<MineheadState>;

/** The Minehead page of a state.
 *  @param shown - The plan; null while there is none to show.
 *  @param playButton - The button of the `play` mode. */
export const MineheadView = ({
  state,
  shown = null,
  measured = null,
  triesSeen = null,
  unfinished = null,
  unread = null,
  buyingStoppedAt = null,
  boughtOn = null,
  auto,
  buy,
  playButton,
}: {
  state: GlanceState;
  shown?: ShownPlan | null;
  buy?: BuyProps;
  playButton?: ReactNode;
  /** The switches of Minehead Auto, and what they change. */
  auto?: SwitchProps;
} & FromGame) => {
  if (state.kind !== "ready") {
    return <Alert>{MESSAGES[state.kind]}</Alert>;
  }
  const seen = withSeen(state.glance, state.perHour, { measured, triesSeen });
  const { glance, perHour, baseDamage } = seen;
  const { higher, level, planning } = glance;
  if (glance.open === false) {
    return <Alert>{LOCKED}.</Alert>;
  }
  const ask = planAskOf(glance, perHour, baseDamage);
  const plan = shown ?? (ask && { plan: planningFor(ask), older: false });
  const chance: Part<Chances> = plan?.plan.chance ?? {
    kind: baseDamage === null ? "notMeasured" : "failed",
  };
  const due = {
    save: glance.due,
    remembered: { unfinished, triesSeen, unread, buyingStoppedAt, boughtOn },
    plan: duePlanOf(plan),
    switches: auto?.switches,
  };
  return (
    <div className="flex flex-col gap-3">
      <Head chance={chance} newer={state.newer} seen={seen} />
      <DueSummary input={due} />
      {glance.open === null && (
        <Alert className="mb-0" tone="warn">
          The Save does not say whether Minehead is open
        </Alert>
      )}
      {higher !== null && (
        <Alert className="mb-0" tone="warn">
          {`Character ${higher.character + 1} has a higher Research level: ${higher.level}, the active one ${level}. The active character's level opens the Minehead upgrades`}
        </Alert>
      )}
      {(plan !== null || glance.next !== "all-beaten") && (
        <Jobs
          auto={auto}
          buy={buy}
          due={due}
          glance={glance}
          playButton={playButton}
          shown={plan}
        />
      )}
      {plan === null && glance.next !== "all-beaten" && (
        <div className="font-mono text-[12px] text-foreground" data-buy-due>
          Buying <DueWhy input={due} job="buy" />
          {auto && <JobSwitch {...auto} job="buy" />}
        </div>
      )}
      {planning.kind === "missing" && (
        <Alert className="mb-0" tone="warn">
          {`What to buy and how to play cannot be planned, and the app does not guess. The Save does not say ${planning.what.join("; nor ")}`}
        </Alert>
      )}
      {glance.next !== "all-beaten" && (
        <>
          <Doublers
            left={glance.doublersLeft}
            ranking={plan?.plan.doublers ?? null}
          />
          <Cuts chance={chance} glance={glance} />
        </>
      )}
      <Upgrades glance={glance} />
    </div>
  );
};

/** The Minehead page of a Save's text; "" for no Save. */
export const MineheadPage = ({
  rawJson,
  buy,
  playButton,
  auto,
  ...fromGame
}: {
  rawJson: string;
  buy?: BuyProps;
  playButton?: ReactNode;
  auto?: SwitchProps;
} & FromGame) => {
  const { measured = null, triesSeen = null } = fromGame;
  const state = useGlance(rawJson);
  const isReady = state.kind === "ready";
  const saved = isReady ? state.glance : null;
  const savedRate = isReady ? state.perHour : null;
  // The same object until something in it changes, as the plan is asked by it
  const seen = useMemo(
    () => saved && withSeen(saved, savedRate, { measured, triesSeen }),
    [saved, savedRate, measured, triesSeen]
  );
  const shown = usePlan(
    seen?.glance ?? null,
    seen?.perHour ?? null,
    seen?.baseDamage ?? null
  );
  return (
    <MineheadView
      {...fromGame}
      auto={auto}
      buy={buy}
      playButton={playButton}
      shown={shown}
      state={state}
    />
  );
};
