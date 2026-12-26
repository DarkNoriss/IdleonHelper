// The Prisma order: the player's own list, sorted and edited by hand.
import { useState } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { bubbleLabel } from "@/shared/alchemy/bubble-labels";
import { flatLevels } from "@/shared/alchemy/bubble-order";
import { type Bubble, BUBBLES, bubbleAt } from "@/shared/alchemy/bubbles";
import {
  FRAGMENTS_PER_PRISMA,
  type PrismaPlan,
  planPrismaBubbles,
} from "@/shared/alchemy/prisma-order";
import { NOT_UNDONE, whyNoPrisma } from "@/shared/alchemy/prisma-words";
import type { AlchemyData } from "@/types/alchemy";
import { BubbleSelect, Cell, Heading, Row, SortButtons, Table } from "./parts";
import {
  count,
  idle,
  levelText,
  type RowText,
  UNKNOWN,
} from "./words";

export const prismaText = (
  alchemy: AlchemyData,
  order: readonly number[]
): RowText => {
  const plan = planPrismaBubbles(alchemy, order);
  const why = whyNoPrisma(plan, alchemy.prismaFragments, order);
  if (plan === null || why !== null) {
    return idle(why ?? UNKNOWN);
  }
  const fragments = Math.floor(alchemy.prismaFragments!);
  return {
    now: `${count(plan.make.length, "Prisma bubble")} can be made: ${plan.make.map(bubbleLabel).join(", ")}`,
    more: `takes ${plan.make.length * FRAGMENTS_PER_PRISMA} of ${count(fragments, "fragment")} · ${NOT_UNDONE}`,
    isIdle: false,
  };
};

const standText = (
  flatIndex: number,
  { prismaticBubbleFlatIndices, prismaFragments }: AlchemyData,
  plan: PrismaPlan | null
): string => {
  const is = (one: { flatIndex: number } | null) =>
    one?.flatIndex === flatIndex;
  if (prismaticBubbleFlatIndices?.has(flatIndex)) {
    return "done";
  }
  if (plan === null) {
    return UNKNOWN;
  }
  if (plan.make.some(is)) {
    return "can be made";
  }
  if (is(plan.next)) {
    return `next, at ${Math.floor(prismaFragments!) % FRAGMENTS_PER_PRISMA} of ${FRAGMENTS_PER_PRISMA} fragments`;
  }
  if (is(plan.unread)) {
    return "level unknown, so the list stops here";
  }
  return plan.passedOver.some(({ bubble }) => is(bubble))
    ? "passed over: not found yet"
    : "waits";
};

/** The Bubbles the player can still put on the list. */
export const addable = (
  { prismaticBubbleFlatIndices: done }: AlchemyData,
  order: readonly number[]
): Bubble[] =>
  BUBBLES.filter(
    ({ active, flatIndex }) =>
      !(active || order.includes(flatIndex) || done?.has(flatIndex))
  );

const multiplierText = ({ prismaMultiplier }: AlchemyData): string =>
  `${prismaMultiplier.missing.length > 0 ? "at least " : ""}x${prismaMultiplier.value.toFixed(2)}`;

export const PrismaDetail = ({
  alchemy,
  order,
  onChange,
}: {
  alchemy: AlchemyData;
  order: readonly number[];
  onChange: (order: readonly number[]) => void;
}) => {
  const [picked, setPicked] = useState("");
  const plan = planPrismaBubbles(alchemy, order);
  const levels = flatLevels(alchemy.bubbleLevels);
  const done = alchemy.prismaticBubbleFlatIndices;
  const outside = [...(done ?? [])].filter((one) => !order.includes(one));
  return (
    <div className="flex flex-col gap-2 text-[10.5px]">
      <Heading
        note={`${FRAGMENTS_PER_PRISMA} fragments make one, for good: ${NOT_UNDONE}. Its bonus is multiplied, now by ${multiplierText(alchemy)}. A Bubble not on the list is never made one.`}
      >
        Prisma order
        {done !== null &&
          `, ${order.filter((one) => done.has(one)).length} of ${order.length} done`}
      </Heading>
      {order.length > 0 && (
        <Table heads={["#", "Bubble", "level", "how it stands", ""]}>
          {order.map((flatIndex, i) => {
            const name = bubbleLabel(bubbleAt(flatIndex)!);
            const level = levels[flatIndex] ?? null;
            return (
              <Row key={flatIndex}>
                <Cell>{i + 1}</Cell>
                <Cell>{name}</Cell>
                <Cell>{level === null ? UNKNOWN : levelText(level)}</Cell>
                <Cell>{standText(flatIndex, alchemy, plan)}</Cell>
                <Cell>
                  <SortButtons
                    at={i}
                    list={order}
                    name={name}
                    onChange={onChange}
                  />
                </Cell>
              </Row>
            );
          })}
        </Table>
      )}
      <div className="flex items-center gap-1.5">
        <BubbleSelect
          bubbles={addable(alchemy, order)}
          label="Bubble to add to the Prisma order"
          onChange={setPicked}
          value={picked}
        />
        <SmBtn
          disabled={picked === ""}
          onClick={() => {
            onChange([...order, Number(picked)]);
            setPicked("");
          }}
        >
          add to the list
        </SmBtn>
        <span className="text-text-muted">
          an active Bubble cannot be a Prisma bubble
        </span>
      </div>
      {outside.length > 0 && (
        <div className="text-text-dim">
          Prisma bubbles not on the list:{" "}
          {outside
            .map((one) => bubbleAt(one)?.name ?? `unknown Bubble ${one}`)
            .join(", ")}
        </div>
      )}
    </div>
  );
};
