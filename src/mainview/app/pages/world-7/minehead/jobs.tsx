// The page's two rows, one per job: what to buy, and how to play. A row opens
// to its list or its table. Each has its button, and its switch: whether
// Minehead Auto does the job.
import type { ReactNode } from "react";
import { Alert } from "@/components/terminal/alert";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { notateNumber } from "@/lib/notateNumber";
import { cn } from "@/lib/utils";
import type { BuyPlan } from "@/shared/minehead/buy-plan";
import type { LaterBuy } from "@/shared/minehead/buys-ahead";
import type { HandTable } from "@/shared/minehead/hand-table";
import type { AutoView } from "./auto-view";
import { BuyAction, type BuyProps } from "./buy-action";
import { type DueNow, DueWhy } from "./due-now";
import type { MineheadGlance } from "./glance";
import type { Part } from "./plan-keeper";
import {
  buyText,
  byUpgrade,
  chanceIn,
  chanceText,
  GAME_OPEN,
  NO_CURRENCY_BUYS,
  NO_RATE,
  partText,
  playText,
  reasonText,
  type RowText,
  savingText,
  upgradeText,
  whenText,
} from "./plan-words";
import type { ShownPlan } from "./use-plan";

export type SwitchProps = Pick<AutoView, "switches" | "onSwitch">;

/** Whether Minehead Auto does the job. */
export const JobSwitch = ({
  job,
  switches,
  onSwitch,
}: SwitchProps & { job: "buy" | "play" }) => (
  <span
    data-switch={job}
    title="Whether Minehead Auto does this. A change counts from its next Run"
  >
    <TermCheckbox
      checked={switches[job]}
      label={<span className="text-[10.5px] text-text-dim">Minehead Auto</span>}
      onChange={(on) => onSwitch(job, on)}
    />
  </span>
);

const Row = ({
  name,
  text: { now, more, gain },
  due,
  open,
  button,
  auto,
  children,
}: {
  name: "buy" | "play";
  text: RowText;
  due: DueNow;
  open?: boolean;
  /** Starts the job; a click on it does not open the row. */
  button?: ReactNode;
  auto?: SwitchProps;
  children: ReactNode;
}) => (
  <div className="flex border-b border-border-soft last:border-b-0">
    <details className="group min-w-0 flex-1" data-job={name} open={open}>
      <summary className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-surface">
        <span aria-hidden className="w-3 shrink-0 text-[12px] text-text-muted">
          <span className="group-open:hidden">▸</span>
          <span className="hidden group-open:inline">▾</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] text-foreground">{now}</span>{" "}
          <span className="block text-[10.5px] leading-[1.5] text-text-dim">
            {more}
          </span>{" "}
          <DueWhy input={due} job={name} />
        </span>
        {gain && (
          <span className="shrink-0 text-right text-[10.5px] text-text-dim">
            <b className="text-success">{gain[0]}</b>{" "}
            <span className="block">{gain[1]}</span>
          </span>
        )}
        {button && <span className="shrink-0">{button}</span>}
      </summary>
      <div className="flex flex-col gap-3 border-t border-border-soft bg-panel-2/40 px-4 py-3 text-[11px] leading-[1.6] text-text-dim">
        {children}
      </div>
    </details>
    {auto && (
      <div className="shrink-0 px-3 py-3">
        <JobSwitch {...auto} job={name} />
      </div>
    )}
  </div>
);

const CELL = "py-0.5 pr-4 align-top";

const BuyList = ({ plan }: { plan: BuyPlan }) => {
  const { buys, savingFor } = plan;
  return (
    <>
      {buys.length > 0 && (
        <table className="self-start text-left">
          <thead className="text-[10px] text-text-muted">
            <tr>
              <th className={cn(CELL, "font-normal")}>buy</th>
              <th className={cn(CELL, "font-normal")}>level</th>
              <th className={cn(CELL, "font-normal")}>cost</th>
              <th className={cn(CELL, "font-normal")}>
                why, for its first level
              </th>
            </tr>
          </thead>
          <tbody>
            {byUpgrade(buys).map(({ upgrade, from, to, cost, why }) => (
              <tr data-buy={upgrade} key={upgrade}>
                <td className={cn(CELL, "text-foreground")}>
                  {upgradeText(upgrade)}
                </td>
                <td className={CELL}>{`${from} → ${to}`}</td>
                <td className={CELL}>{notateNumber(cost)}</td>
                <td className={CELL}>{reasonText(why)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {savingFor !== null && (
        <div data-saving>
          <span className="text-foreground">
            {buys.length > 0 ? "Then " : "Now "}
            {savingText(savingFor)}
          </span>
          {` · it costs ${notateNumber(savingFor.cost)}`}
          <div className="mt-1 h-1.5 max-w-[360px] overflow-hidden rounded bg-surface">
            <div
              className="h-full bg-amber"
              style={{
                width: `${100 * (1 - savingFor.short / savingFor.cost)}%`,
              }}
            />
          </div>
        </div>
      )}
    </>
  );
};

const Later = ({
  later,
  isRateKnown,
}: {
  later: Part<LaterBuy[]>;
  isRateKnown: boolean;
}) => (
  <div>
    <div className="text-text-muted">
      {`what comes after, as planned today; ${isRateKnown ? `times are ${GAME_OPEN}, and ` : ""}it moves with every Save`}
    </div>
    {later.kind === "ready" && later.answer.length === 0 && "nothing in sight"}
    {later.kind === "ready" ? (
      <table className="text-left">
        <tbody>
          {later.answer.map((buy) => (
            <tr
              data-later-buy={buy.upgrade}
              key={`${buy.upgrade} ${buy.level}`}
            >
              {isRateKnown && (
                <td className={cn(CELL, "text-amber")}>{whenText(buy)}</td>
              )}
              <td className={cn(CELL, "text-foreground")}>
                {`${upgradeText(buy.upgrade)} ${buy.level}`}
              </td>
              <td className={CELL}>{notateNumber(buy.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      partText(later.kind)
    )}
  </div>
);

const Hand = ({ table }: { table: HandTable }) => {
  const { hpLeft, rows, block, button } = table;
  const hasGolden = rows.some(({ cells }) =>
    cells.some(({ goldenFirst }) => goldenFirst)
  );
  return (
    <>
      <p>Reveal this many safe tiles, then ATTACK.</p>
      <table className="self-start text-center" data-hand>
        <thead className="text-text-muted">
          <tr>
            <th className="pr-4 text-left font-normal">HP left</th>
            {hpLeft.map((share) => (
              <th className="w-[74px] font-normal" key={share}>
                {share === 1 ? "all" : `${100 * share}%`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ lives, cells }) => (
            <tr data-lives={lives} key={lives}>
              <td className="pr-4 text-left">
                {lives === 1 ? "last life" : `${lives} lives`}
              </td>
              {cells.map(({ attackAfter, goldenFirst }, i) => (
                <td
                  className="border border-border-soft py-0.5 text-[13px] text-foreground"
                  key={hpLeft[i]}
                >
                  {attackAfter}
                  {goldenFirst && <span className="text-amber">*</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hasGolden && (
        <p>
          <span className="text-amber">*</span> reveal the Golden Tiles first.
          Elsewhere keep them for the end of the Turn.
        </p>
      )}
      {block && <p>While a Block is left, go on past the number.</p>}
      {button === "always" && (
        <p>Use the button that shows a Depth Charge from the first Turn on.</p>
      )}
      {button === "lastLife" && (
        <p>Keep the button that shows a Depth Charge for the last life.</p>
      )}
      <p className="text-text-muted">
        Modelled, for this Opponent and your upgrades with the list above
        bought.
      </p>
    </>
  );
};

const playRow = (
  glance: MineheadGlance,
  chance: ShownPlan["plan"]["chance"] | null
): RowText => {
  const now = playText(glance);
  if (chance === null) {
    return { now, more: "Its chance to win is not planned from this Save" };
  }
  if (chance.kind !== "ready") {
    return { now, more: `Chance to win: ${partText(chance.kind)}` };
  }
  const { after } = chance.answer;
  const { triesLeft } = glance;
  return {
    now,
    more: `${chanceText(after.chance)} a game with the list bought, ${chanceText(chance.answer.now.chance)} before. A win gives its try back`,
    ...(triesLeft !== null &&
      triesLeft > 0 && {
        gain: [
          chanceText(chanceIn(after, triesLeft)),
          "to beat it today, modelled",
        ],
      }),
  };
};

const BuyRow = ({
  shown,
  buy,
  due,
  auto,
}: {
  shown: ShownPlan;
  buy?: BuyProps;
  auto?: SwitchProps;
  due: DueNow;
}) => {
  const { buys, later, ask } = shown.plan;
  const isRateKnown = ask.input.currencyPerHour !== null;
  return (
    <Row auto={auto} due={due} name="buy" open text={buyText(buys)}>
      {buy && <BuyAction {...buy} shown={shown} />}
      {buys.kind === "ready" ? (
        <>
          <BuyList plan={buys.answer} />
          {!isRateKnown && (
            <p className="text-text-muted">
              {`${NO_RATE}. ${NO_CURRENCY_BUYS}.`}
            </p>
          )}
          <Later isRateKnown={isRateKnown} later={later} />
        </>
      ) : (
        <p>{partText(buys.kind)}</p>
      )}
    </Row>
  );
};

/** @param shown - null when this Save gives no plan: the tries can be played
 *   all the same. */
export const Jobs = ({
  glance,
  shown,
  due,
  buy,
  playButton,
  auto,
}: {
  glance: MineheadGlance;
  shown: ShownPlan | null;
  due: DueNow;
  /** Left out, the row has no button. */
  buy?: BuyProps;
  playButton?: ReactNode;
  /** Left out, the rows have no switches. */
  auto?: SwitchProps;
}) => {
  const plan = shown?.plan ?? null;
  return (
    <>
      {shown?.older && (
        <Alert className="mb-0" tone="warn">
          This plan is of an older Save: your Mine Currency has changed since.
          Planning again…
        </Alert>
      )}
      <div className="overflow-hidden rounded-[5px] border border-border bg-panel font-mono">
        {shown !== null && (
          <BuyRow auto={auto} buy={buy} due={due} shown={shown} />
        )}
        <Row
          auto={auto}
          button={playButton}
          due={due}
          name="play"
          text={playRow(glance, plan?.chance ?? null)}
        >
          <p className="text-foreground">Play by hand: when to attack</p>
          <p>Attack at once when the Hit shown beats the HP left.</p>
          {plan?.hand.kind === "ready" && <Hand table={plan.hand.answer} />}
          {plan !== null && plan.hand.kind !== "ready" && (
            <p>
              {`After how many safe tiles else, by lives and HP left: ${partText(plan.hand.kind)}`}
            </p>
          )}
        </Row>
      </div>
    </>
  );
};
