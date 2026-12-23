// The open buys row: the numbered list, and the grid with those buys and the
// today / changes / after switch.
import {
  buyLines,
  numbersText,
  passedOverText,
  takers,
  unknownText,
} from "./buy-words";
import type { ResearchGlance, SquareGlance } from "./glance";
import { GridBoard, GridLegend, type SquareBuys } from "./grid-board";
import { LayoutSwitch, type LayoutView } from "./layout-switch";
import type { BuyAnswer } from "./plan-job";
import type { LensPlanState } from "./use-lens-plan";
import { bonusName, count, squareAt } from "./words";

const LIST = "font-mono text-[11px] leading-[1.7] text-text-dim";

const Takers = ({ glance }: { glance: ResearchGlance }) => (
  <ul className={LIST}>
    {takers(glance).map(({ index, name, level, maxLevel }) => (
      <li key={index}>
        <span className="inline-block w-8 text-amber">{squareAt(index)}</span>
        <span className="text-foreground">{name}</span> {level}/{maxLevel}
      </li>
    ))}
  </ul>
);

const BuyList = ({
  buys,
  squares,
}: {
  buys: BuyAnswer["buys"];
  squares: readonly SquareGlance[];
}) => {
  const names = new Map(squares.map(({ index, name }) => [index, name]));
  return (
    <ol className={LIST}>
      {buyLines(buys).map((line) => (
        <li className="flex gap-2" data-buy={line.square} key={line.first}>
          <span className="w-9 shrink-0 text-right text-amber">
            {numbersText(line)}
          </span>
          <span className="min-w-0">
            <span className="text-foreground">
              {squareAt(line.square)} {names.get(line.square)}
            </span>{" "}
            {line.from} → {line.to}
            <span className="block text-[10.5px] leading-[1.4]">
              {line.why} · {line.gain}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
};

const BuyWords = ({
  answer,
  squares,
}: {
  answer: BuyAnswer;
  squares: readonly SquareGlance[];
}) => {
  const { buys, points, passedOver, unknown, missing } = answer;
  // The gains order nothing once every EXP square is at its maximum.
  const byGain =
    buys.some(({ gain }) => gain !== null) ||
    squares.some(({ isExp, level, maxLevel }) => isExp && level < maxLevel);
  const unsure = [
    answer.estimate
      ? "the Additive part of the Research multiplier is not measured yet"
      : "",
    missing.length > 0
      ? `${count(missing.length, "bonus counts", "bonuses count")} as 0: ${missing.map(bonusName).join(", ")}`
      : "",
  ].filter((reason) => reason !== "");
  return (
    <div className="flex flex-col gap-1 font-mono text-[11px] leading-[1.5] text-text-dim">
      {points === null && buys.length > 0 && (
        <p>
          How many Research Points are left is not known, so these are only the
          next levels in order.
        </p>
      )}
      {points !== null && points > buys.length && (
        <p>
          {count(
            points - buys.length,
            "Research Point stays",
            "Research Points stay"
          )}{" "}
          unspent: nothing else can be bought that does something now.
        </p>
      )}
      {passedOver.map((square) => (
        <p key={square.square}>{passedOverText(square)}.</p>
      ))}
      {unknown.map((square) => (
        <p className="text-warn" key={square}>
          {unknownText(square)}.
        </p>
      ))}
      {byGain && (
        <p>
          The gains count the next 30 days
          {unsure.length > 0 &&
            `, and the order is an estimate: ${unsure.join(", and ")}`}
          .
        </p>
      )}
      {byGain && !answer.proven && (
        <p className="text-warn">
          Not proven best: a search behind the gains stopped at its limit.
        </p>
      )}
    </div>
  );
};

const PENDING: Record<Exclude<LensPlanState["kind"], "ready">, string> = {
  none: "no plan: the Research level is not known",
  planning: "planning…",
  failed: "the buys could not be planned",
};

/** Each square to buy with its numbers in the list and the level it gets. */
const buysBySquare = (buys: BuyAnswer["buys"]): Map<number, SquareBuys> => {
  const bySquare = new Map<number, SquareBuys>();
  for (const line of buyLines(buys)) {
    const before = bySquare.get(line.square);
    const numbers = numbersText(line);
    bySquare.set(line.square, {
      numbers: before ? `${before.numbers}, ${numbers}` : numbers,
      to: line.to,
    });
  }
  return bySquare;
};

export const BuyBoard = ({
  glance,
  plan,
  view,
  onView,
}: {
  glance: ResearchGlance;
  plan: LensPlanState;
  view: LayoutView;
  onView: (view: LayoutView) => void;
}) => {
  const { squares } = glance;
  const answer = plan.kind === "ready" ? plan.answer.buys : null;
  const planned = answer !== null && answer.buys.length > 0;
  const shown = planned ? view : "today";
  const bySquare = buysBySquare(answer?.buys ?? []);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <LayoutSwitch onView={onView} planned={planned} view={view} />
        {plan.kind !== "ready" && (
          <span className="font-mono text-[11px] text-text-dim">
            {PENDING[plan.kind]}
          </span>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
        {answer === null ? (
          <Takers glance={glance} />
        ) : (
          <div className="flex flex-col gap-3">
            <BuyList buys={answer.buys} squares={squares} />
            <BuyWords answer={answer} squares={squares} />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <GridBoard
            buys={shown === "changes" ? bySquare : undefined}
            showOpen={shown === "today"}
            squares={
              shown === "after"
                ? squares.map((square) => ({
                    ...square,
                    level: bySquare.get(square.index)?.to ?? square.level,
                  }))
                : squares
            }
          />
          <GridLegend
            showBuys={shown === "changes"}
            showOpen={shown === "today"}
          />
        </div>
      </div>
    </div>
  );
};
