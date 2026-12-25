// The Bubble order: the first ones, all of them, or those of a name.
import { useState } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { TermInput } from "@/components/terminal/term-input";
import { CAULDRON_NAMES } from "@/shared/alchemy/bubble-labels";
import { BUBBLES_PER_CAULDRON, CAULDRON_ORDER } from "@/types/alchemy";
import type { DayGlance, LeftOutRow, OrderRow } from "./day-glance";
import { Cell, Heading, Row, Table } from "./parts";
import {
  LEFT_OUT,
  levelText,
  paidText,
  shareText,
  timesText,
  UNKNOWN,
} from "./words";

const FIRST = 12;

export type OrderView = { all: boolean; name: string };

/** What the table shows of the order and of the Bubbles left out. */
export const shownOf = (
  { order, leftOut }: Pick<DayGlance, "order" | "leftOut">,
  { all, name }: OrderView
): { rows: (OrderRow & { place: number })[]; out: LeftOutRow[] } => {
  const placed = order.map((row, i) => ({ ...row, place: i + 1 }));
  const wanted = name.trim().toLowerCase();
  if (wanted !== "") {
    const isWanted = (one: { name: string | null }) =>
      one.name?.toLowerCase().includes(wanted) ?? false;
    return { rows: placed.filter(isWanted), out: leftOut.filter(isWanted) };
  }
  return all
    ? { rows: placed, out: leftOut }
    : { rows: placed.slice(0, FIRST), out: [] };
};

const shareCell = ({ share, shareAfterToday }: OrderRow): string => {
  if (share === null || shareAfterToday === null) {
    return "no highest value";
  }
  const [now, then] = [shareText(share), shareText(shareAfterToday)];
  return now === then ? now : `${now} → ${then}`;
};

/** A Bubble the app does not know has only its place. */
const placeName = (flatIndex: number): string =>
  `Bubble ${(flatIndex % BUBBLES_PER_CAULDRON) + 1} of ${CAULDRON_NAMES[CAULDRON_ORDER[Math.floor(flatIndex / BUBBLES_PER_CAULDRON)]!]}`;

export const OrderTable = ({
  day,
  skipped,
  onSkip,
  initial = { all: false, name: "" },
}: {
  day: Pick<DayGlance, "order" | "leftOut">;
  /** By `flatIndex`. */
  skipped: readonly number[];
  onSkip: (flatIndex: number, skip: boolean) => void;
  initial?: OrderView;
}) => {
  const [view, setView] = useState(initial);
  const { rows, out } = shownOf(day, view);
  const skipButton = (flatIndex: number, name: string) => {
    const isSkipped = skipped.includes(flatIndex);
    return (
      <SmBtn
        aria-label={isSkipped ? `take ${name} back in` : `skip ${name}`}
        className="whitespace-nowrap"
        onClick={() => onSkip(flatIndex, !isSkipped)}
      >
        {isSkipped ? "take back" : "skip"}
      </SmBtn>
    );
  };
  return (
    <section data-part="order">
      <Heading note="The goals first, then the Bubble whose value grows by the largest share with one upgrade.">
        Bubble order
      </Heading>
      <div className="mb-1.5 flex items-center gap-1.5">
        <TermInput
          aria-label="find a Bubble"
          onChange={(name) => setView({ ...view, name })}
          placeholder="find a Bubble by name"
          value={view.name}
        />
        <SmBtn
          className="shrink-0"
          onClick={() => setView({ ...view, all: !view.all })}
        >
          {view.all
            ? `show the first ${FIRST}`
            : `show all ${day.order.length + day.leftOut.length}`}
        </SmBtn>
      </div>
      {rows.length + out.length === 0 ? (
        <div className="text-[10.5px] text-text-dim">
          {view.name.trim() === ""
            ? "no Bubble is in the order yet"
            : "no Bubble of that name"}
        </div>
      ) : (
        <Table
          heads={[
            "#",
            "Bubble",
            "level",
            "of its highest value, now → after today",
            "one more upgrade",
            "paid with",
            "",
          ]}
        >
          {rows.map((row) => (
            <Row key={row.flatIndex}>
              <Cell>{row.place}</Cell>
              <Cell>
                {row.name}
                {row.why.kind === "goal" && (
                  <span className="text-amber">
                    {` goal ${levelText(row.why.level)}`}
                  </span>
                )}
              </Cell>
              <Cell>{levelText(row.level)}</Cell>
              <Cell>{shareCell(row)}</Cell>
              <Cell>{timesText(row.gain)}</Cell>
              <Cell>{paidText(row.paid)}</Cell>
              <Cell>{skipButton(row.flatIndex, row.name)}</Cell>
            </Row>
          ))}
          {out.map(({ flatIndex, name, level, why }) => (
            <Row key={flatIndex}>
              <Cell>–</Cell>
              <Cell>{name ?? placeName(flatIndex)}</Cell>
              <Cell>{level === null ? UNKNOWN : levelText(level)}</Cell>
              <Cell span={3}>
                <span className="text-text-dim">left out: {LEFT_OUT[why]}</span>
              </Cell>
              <Cell>{name !== null && skipButton(flatIndex, name)}</Cell>
            </Row>
          ))}
        </Table>
      )}
    </section>
  );
};
