// The Bubble goals: levels brought up before the order goes by growth.
import { useState } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { bubbleLabel } from "@/shared/alchemy/bubble-labels";
import type { BubbleGoal } from "@/shared/alchemy/bubble-order";
import { BUBBLES, bubbleAt } from "@/shared/alchemy/bubbles";
import { isGoalLevel } from "@/shared/alchemy/settings";
import {
  BubbleSelect,
  Cell,
  Heading,
  NumberInput,
  Row,
  SortButtons,
  Table,
} from "./parts";
import { levelText } from "./words";

const FIRST_LEVEL = 500;

/** How a goal stands. */
const standText = (
  goal: number,
  level: number | null,
  isSkipped: boolean
): string => {
  if (isSkipped) {
    return "skipped, so it waits";
  }
  if (level === null) {
    return "the Save does not say its level";
  }
  if (level <= 0) {
    return "not found yet, so it waits";
  }
  return `${level >= goal ? "reached, " : ""}at ${levelText(level)}`;
};

export const Goals = ({
  goals,
  levels,
  skipped,
  onChange,
}: {
  goals: readonly BubbleGoal[];
  /** By `flatIndex`. */
  levels: readonly (number | null)[];
  skipped: readonly number[];
  onChange: (goals: readonly BubbleGoal[]) => void;
}) => {
  const [picked, setPicked] = useState("");
  const [level, setLevel] = useState(FIRST_LEVEL);
  const isGoal = ({ flatIndex }: { flatIndex: number }) =>
    goals.some((goal) => goal.flatIndex === flatIndex);
  return (
    <section data-part="goals">
      <Heading note="From the top, before the Bubble order goes by growth.">
        Bubble goals
      </Heading>
      {goals.length === 0 ? (
        <div className="text-[10.5px] text-text-dim">
          no goal: the order goes by growth alone
        </div>
      ) : (
        <Table heads={["Bubble", "to level", "now", ""]}>
          {goals.map((goal, i) => {
            const { flatIndex } = goal;
            const name = bubbleLabel(bubbleAt(flatIndex)!);
            return (
              <Row key={flatIndex}>
                <Cell>{name}</Cell>
                <Cell>
                  <NumberInput
                    isValid={isGoalLevel}
                    label={`goal of ${name}`}
                    onChange={(next) =>
                      onChange(goals.with(i, { flatIndex, level: next }))
                    }
                    value={goal.level}
                  />
                </Cell>
                <Cell>
                  {standText(
                    goal.level,
                    levels[flatIndex] ?? null,
                    skipped.includes(flatIndex)
                  )}
                </Cell>
                <Cell>
                  <SortButtons
                    at={i}
                    list={goals}
                    name={name}
                    onChange={onChange}
                  />
                </Cell>
              </Row>
            );
          })}
        </Table>
      )}
      <div className="mt-1.5 flex items-center gap-1.5">
        <BubbleSelect
          bubbles={BUBBLES.filter((bubble) => !isGoal(bubble))}
          label="Bubble of a new goal"
          onChange={setPicked}
          value={picked}
        />
        <NumberInput
          isValid={isGoalLevel}
          label="level of a new goal"
          onChange={setLevel}
          value={level}
        />
        <SmBtn
          disabled={picked === ""}
          onClick={() => {
            onChange([...goals, { flatIndex: Number(picked), level }]);
            setPicked("");
          }}
        >
          add goal
        </SmBtn>
      </div>
    </section>
  );
};
