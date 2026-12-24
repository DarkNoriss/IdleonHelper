import { Alert } from "@/components/terminal/alert";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import { notateNumber } from "@/lib/notateNumber";
import { OPPONENTS } from "@/shared/minehead/tables";
import { SQUARES, squareAt } from "@/shared/research/tables";
import { Cuts } from "./cuts";
import type { MineheadGlance, OpponentGlance } from "./glance";
import { Upgrades } from "./upgrades";
import { type GlanceState, useGlance } from "./use-glance";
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

const Head = ({
  glance,
  newer,
}: {
  glance: MineheadGlance;
  newer: boolean;
}) => {
  const { next, mineCurrency } = glance;
  const age = useTickingAge(glance.savedAt);
  const sinceReset = useTickingAge(glance.resetAt);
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
      <div className="grid grid-cols-3 gap-2">
        {next !== "all-beaten" && (
          <Tile
            label="chance to win"
            name="chance"
            note="the app has not read your base damage in the game yet"
            value="not measured yet"
          />
        )}
        <Tile
          label="daily tries left"
          name="tries"
          note={resetText(sinceReset === null ? null : -sinceReset)}
          value={triesText(glance.triesLeft, glance.triesADay)}
        />
        <Tile
          label="Mine Currency"
          name="currency"
          value={mineCurrency === null ? UNKNOWN : notateNumber(mineCurrency)}
        />
      </div>
      <div className="text-[10.5px] text-text-dim">
        {age === null
          ? "as of the Save, age unknown"
          : `as of the Save, written ${fmtAge(Math.max(0, age))} by the game's clock`}
        {newer && " · reading a newer one…"}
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

/** The Minehead page of a state. */
export const MineheadView = ({ state }: { state: GlanceState }) => {
  if (state.kind !== "ready") {
    return <Alert>{MESSAGES[state.kind]}</Alert>;
  }
  const { glance, newer } = state;
  const { higher, level } = glance;
  if (glance.open === false) {
    return <Alert>{LOCKED}.</Alert>;
  }
  return (
    <div className="flex flex-col gap-3">
      <Head glance={glance} newer={newer} />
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
      <Upgrades glance={glance} />
      {glance.next !== "all-beaten" && <Cuts glance={glance} />}
    </div>
  );
};

/** The Minehead page of a Save's text; "" for no Save. */
export const MineheadPage = ({ rawJson }: { rawJson: string }) => (
  <MineheadView state={useGlance(rawJson)} />
);
