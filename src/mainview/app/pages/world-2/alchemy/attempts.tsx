// Vial attempts: what is left of the day's, and the Vials not found yet.
import { notateNumber } from "@/lib/notateNumber";
import { itemName } from "@/shared/alchemy/item-names";
import type { AttemptPlan } from "@/shared/alchemy/vial-jobs";
import type { AlchemyData } from "@/types/alchemy";
import { Cell, Heading, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import { count, idle, notPlanned, type RowText } from "./words";

const BECAUSE: Record<NonNullable<AttemptPlan["because"]>, string> = {
  allFound: "every Vial is found",
  noAttemptsLeft: "none left today",
  noItemHeld: "the storage holds no item of a Vial not found yet",
  attemptsUnread: "the Save does not say how many are left today",
  itemsUnread: "the Save does not say enough of the Vials or the storage",
};

export const attemptsText = (
  { vialAttemptsLeft: left }: AlchemyData,
  state: DayState
): RowText => {
  if (state.kind !== "ready") {
    return idle(notPlanned(state));
  }
  const { because, items } = state.day.attempts;
  if (because !== null) {
    return idle(
      because === "noItemHeld"
        ? `${count(left ?? 0, "attempt")} left today, but ${BECAUSE[because]}`
        : BECAUSE[because]
    );
  }
  const [{ vial }] = items as [AttemptPlan["items"][number]];
  return {
    now: `${count(left ?? 0, "attempt")} left today, for ${vial.name}`,
    more: `takes one ${itemName(vial.item)} each, with a chance of ${vial.chance}% a roll`,
    isIdle: false,
  };
};

export const AttemptsDetail = ({ state }: { state: DayState }) => {
  if (state.kind !== "ready") {
    return (
      <div className="text-[10.5px] text-text-dim">{notPlanned(state)}</div>
    );
  }
  const { attempts, uncounted } = state.day;
  const { items, missing, because } = attempts;
  return (
    <div className="flex flex-col gap-3 text-[10.5px]">
      {items.length > 0 && (
        <section data-part="attempts">
          <Heading note="The best chance first. The next one is for when it is found.">
            What to drop
          </Heading>
          <Table heads={["Vial", "item", "held", "chance of a roll"]}>
            {items.map(({ vial, held }) => (
              <Row key={vial.vial}>
                <Cell>{vial.name}</Cell>
                <Cell>{itemName(vial.item)}</Cell>
                <Cell>{notateNumber(held)}</Cell>
                <Cell>{vial.chance}%</Cell>
              </Row>
            ))}
          </Table>
        </section>
      )}
      {missing.length > 0 && (
        <section data-part="missing">
          <Heading>Vials not found, and no item known to drop</Heading>
          <Table heads={["Vial", "item", "chance of a roll"]}>
            {missing.map(({ vial, name, item, chance }) => (
              <Row key={vial}>
                <Cell>{name}</Cell>
                <Cell>
                  {itemName(item)}
                  {uncounted.includes(item) && (
                    <span className="text-text-dim">
                      , held, but open the storage once first
                    </span>
                  )}
                </Cell>
                <Cell>{chance}%</Cell>
              </Row>
            ))}
          </Table>
        </section>
      )}
      {items.length + missing.length === 0 && because !== null && (
        <div className="text-text-dim">{BECAUSE[because]}</div>
      )}
    </div>
  );
};
