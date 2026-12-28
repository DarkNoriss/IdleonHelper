// The open Grid shapes row: the Research grid with the today / changes / after switch,
// the steps in their order, and what they cost (#414).
import type { LayoutAnswer } from "@/shared/research/plan";
import { samePlace } from "@/shared/research/shape-moves";
import { cornersAt } from "@/shared/research/shapes";
import type { GridShape } from "@/types/research";
import { shapeColor } from "./colors";
import type { ResearchGlance } from "./glance";
import { GridBoard, GridLegend, PITCH, SIZE } from "./grid-board";
import { LayoutSwitch, type LayoutView } from "./layout-switch";
import {
  type BoostChange,
  boostChanges,
  moveText,
  shapeNotes,
} from "./shape-words";
import type { LensPlanState } from "./use-lens-plan";
import { COLUMNS, count } from "./words";

const PENDING: Record<Exclude<LensPlanState["kind"], "ready">, string> = {
  none: "no plan: the Research level is not known",
  planning: "planning…",
  failed: "the Grid shapes could not be planned",
};

/** The game's place of the board's 0, 0: its Grid square 0 has its points
 *  from 18, 27, 3 inside the drawn one. */
const ORIGIN = { x: 15, y: 24 };

const Outline = ({
  shape,
  place,
  look,
}: {
  shape: number;
  place: GridShape;
  look: "lies" | "leaves" | "arrives";
}) => (
  <polygon
    data-outline={look}
    fill={shapeColor(shape)}
    fillOpacity={look === "leaves" ? 0 : 0.12}
    points={cornersAt(shape, place)
      .map(({ x, y }) => `${x - ORIGIN.x},${y - ORIGIN.y}`)
      .join(" ")}
    pointerEvents="none"
    stroke={shapeColor(shape)}
    strokeDasharray={look === "leaves" ? "3 3" : undefined}
    strokeWidth={look === "arrives" ? 2 : 1}
  />
);

const Boost = ({ change }: { change: BoostChange }) => {
  const { square, before, after } = change;
  const gains = after > before;
  return (
    <rect
      data-boost={gains ? "gains" : "loses"}
      fill="none"
      height={SIZE + 2}
      pointerEvents="none"
      stroke={gains ? "var(--primary)" : "var(--warn)"}
      strokeDasharray={gains ? undefined : "3 2"}
      strokeWidth={1.4}
      width={SIZE + 2}
      x={(square.index % COLUMNS) * PITCH - 1}
      y={Math.floor(square.index / COLUMNS) * PITCH - 1}
    />
  );
};

const Steps = ({
  answer,
  shapes,
}: {
  answer: LayoutAnswer["shapes"];
  shapes: ResearchGlance["shapes"];
}) => (
  <ol className="font-mono text-[11px] leading-[1.7] text-text-dim">
    {answer.moves.map((move, i) => (
      <li data-step={move.kind} key={`${i} ${move.shape}`}>
        {i + 1}. <span style={{ color: shapeColor(move.shape) }}>■</span>{" "}
        <span className="text-foreground">{shapes[move.shape]?.name}</span>:{" "}
        {moveText(move)}
      </li>
    ))}
  </ol>
);

export const ShapeBoard = ({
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
  const { shapes, shapePlaces, squares } = glance;
  const answer = plan.kind === "ready" ? plan.answer.shapes : null;
  const shown = answer === null ? "today" : view;
  const changes = answer === null ? [] : boostChanges(squares, answer);
  const places = shown === "today" ? shapePlaces : (answer?.shapes ?? []);
  const moved = (shape: number): boolean =>
    !samePlace(shapePlaces[shape]!, places[shape]!);
  const drawn =
    answer === null || shown === "today"
      ? squares
      : squares.map((square) => ({
          ...square,
          shape: answer.squares[square.index]?.shape ?? null,
        }));
  return (
    <div className="flex flex-col gap-3">
      {shapes.length > 0 && (
        <div className="flex items-center gap-3">
          <LayoutSwitch onView={onView} planned={answer !== null} view={view} />
          {plan.kind !== "ready" && (
            <span className="font-mono text-[11px] text-text-dim">
              {PENDING[plan.kind]}
            </span>
          )}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
        <div className="flex flex-col gap-3">
          {answer !== null && answer.moves.length > 0 && (
            <Steps answer={answer} shapes={shapes} />
          )}
          <ul className="font-mono text-[11px] leading-[1.7] text-text-dim">
            {shapes.map(({ shape, name, percent }) => {
              const on = drawn.filter((square) => square.shape === shape);
              const exp = on.filter(({ isExp }) => isExp).length;
              return (
                <li key={shape}>
                  <span style={{ color: shapeColor(shape) }}>■</span>{" "}
                  <span className="text-foreground">{name}</span> +{percent}% ·{" "}
                  {on.length === 0
                    ? "raises no Grid square"
                    : `${count(on.length, "Grid square")}, ${count(exp, "EXP square")}`}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <GridBoard squares={drawn}>
            {shown === "changes" &&
              changes.map((change) => (
                <Boost change={change} key={change.square.index} />
              ))}
            {shown === "changes" &&
              shapePlaces.map(
                (place, shape) =>
                  moved(shape) && (
                    <Outline
                      key={`outline ${shape}`}
                      look="leaves"
                      place={place}
                      shape={shape}
                    />
                  )
              )}
            {places.map((place, shape) => (
              <Outline
                key={`outline ${shape}`}
                look={shown === "changes" && moved(shape) ? "arrives" : "lies"}
                place={place}
                shape={shape}
              />
            ))}
          </GridBoard>
          <GridLegend />
          {shown === "changes" && changes.length > 0 && (
            <span className="font-mono text-[10px] text-text-dim">
              ringed: gains a boost · dashed: loses one, or the old place of a
              Grid shape
            </span>
          )}
        </div>
      </div>
      {answer !== null && shapes.length > 0 && (
        <div className="flex flex-col gap-1 font-mono text-[11px] leading-[1.5] text-text-dim">
          {shapeNotes(
            answer,
            changes,
            plan.kind === "ready" && plan.answer.additiveMeasured
          ).map(({ warn, text }) => (
            <p className={warn ? "text-warn" : undefined} key={text}>
              {text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
