// Cauldrons: what the brewed progress of each goes into next.
import { BUBBLES_IN_CAULDRON } from "@/shared/alchemy/bubbles";
import type { CauldronPlan } from "@/shared/alchemy/cauldron-jobs";
import {
  BREW_NEXT,
  cauldronName,
  whyNoBar,
} from "@/shared/alchemy/cauldron-words";
import type { AlchemyData } from "@/types/alchemy";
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
        .map(
          ({ cauldron, next }) =>
            `${cauldronName(cauldron)}: ${BREW_NEXT[next!]}`
        )
        .join(" · "),
      isIdle: false,
    };
  }
  return idle(whyNoBar(cauldrons));
};

const nextText = ({ because, next }: CauldronPlan): string => {
  switch (because) {
    case "allFoundAndBoosted":
      return "nothing: it is done";
    case "unread":
      return UNKNOWN;
    default:
      return joined(
        [
          BREW_NEXT[next!],
          because === "barNotFull" ? "once its bar is full" : "",
        ],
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
            <Row key={cauldronName(cauldron)}>
              <Cell>{cauldronName(cauldron)}</Cell>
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
