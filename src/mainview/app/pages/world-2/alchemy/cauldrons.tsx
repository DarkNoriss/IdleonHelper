// Cauldrons: what the brewed progress of each goes into next.
import { CAULDRON_NAMES } from "@/shared/alchemy/bubble-labels";
import { BUBBLES_IN_CAULDRON } from "@/shared/alchemy/bubbles";
import {
  type CauldronPlan,
  HIGHEST_BOOST,
} from "@/shared/alchemy/cauldron-jobs";
import { type AlchemyData, CAULDRON_ORDER } from "@/types/alchemy";
import { Cell, Heading, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import {
  count,
  idle,
  joined,
  notPlanned,
  type RowText,
  UNKNOWN,
} from "./words";

const NEXT: Record<NonNullable<CauldronPlan["next"]>, string> = {
  newBubble: "a new Bubble",
  speed: "Boost Speed",
  luck: "Boost Luck",
  cost: "Boost Cost",
  extra: "Boost Extra",
};

const nameOf = (cauldron: number): string =>
  CAULDRON_NAMES[CAULDRON_ORDER[cauldron]!];

export const cauldronsText = (state: DayState): RowText => {
  if (state.kind !== "ready") {
    return idle(notPlanned(state));
  }
  const { cauldrons } = state.day;
  const ready = cauldrons.filter((one) => one.state === "todo");
  if (ready.length > 0) {
    return {
      now: `${count(ready.length, "cauldron")} with a full bar`,
      more: ready
        .map(({ cauldron, next }) => `${nameOf(cauldron)}: ${NEXT[next!]}`)
        .join(" · "),
      isIdle: false,
    };
  }
  if (cauldrons.every((one) => one.state === "done")) {
    return idle(
      `every Bubble is found, and every Boost is at ${HIGHEST_BOOST}`
    );
  }
  return idle(
    cauldrons.some((one) => one.state === "unknown")
      ? "the Save does not say enough of every cauldron"
      : "no cauldron has a full bar yet"
  );
};

const nextText = ({ because, next }: CauldronPlan): string => {
  switch (because) {
    case "allFoundAndBoosted":
      return "nothing: it is done";
    case "unread":
      return UNKNOWN;
    default:
      return joined(
        [NEXT[next!], because === "barNotFull" ? "once its bar is full" : ""],
        ", "
      );
  }
};

export const CauldronsDetail = ({
  alchemy,
  state,
}: {
  alchemy: AlchemyData;
  state: DayState;
}) => (
  <section className="text-[10.5px]" data-part="cauldrons">
    <Heading note="A full bar goes into a Boost while that costs little beside the next Bubble, else into a new Bubble.">
      Cauldrons
    </Heading>
    <Table
      heads={[
        "cauldron",
        "Bubbles found",
        "Speed",
        "Luck",
        "Cost",
        "Extra",
        "full bars",
        "next",
      ]}
    >
      {alchemy.cauldrons.map(
        ({ bubblesFound, speed, luck, cost, extra }, cauldron) => {
          const plan =
            state.kind === "ready" ? state.day.cauldrons[cauldron]! : null;
          return (
            <Row key={nameOf(cauldron)}>
              <Cell>{nameOf(cauldron)}</Cell>
              <Cell>
                {bubblesFound ?? UNKNOWN} of {BUBBLES_IN_CAULDRON[cauldron]}
              </Cell>
              <Cell>{speed.level ?? UNKNOWN}</Cell>
              <Cell>{luck.level ?? UNKNOWN}</Cell>
              <Cell>{cost.level ?? UNKNOWN}</Cell>
              <Cell>{extra.level ?? UNKNOWN}</Cell>
              <Cell>
                {plan && (plan.bars?.toLocaleString("en-US") ?? UNKNOWN)}
              </Cell>
              <Cell>
                {state.kind === "ready" ? nextText(plan!) : notPlanned(state)}
              </Cell>
            </Row>
          );
        }
      )}
    </Table>
  </section>
);
