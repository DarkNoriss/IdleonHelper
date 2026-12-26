// Liquids: how full they are, and what goes into their Cap and Rate levels.
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import type {
  LiquidUpgrade,
  OverflowPlan,
  StoredClick,
} from "@/shared/alchemy/liquid-jobs";
import type { AlchemyData, SavedLiquid } from "@/types/alchemy";
import { Cell, Heading, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import {
  count,
  idle,
  joined,
  liquidName,
  notPlanned,
  type RowText,
  UNKNOWN,
} from "./words";

const UPGRADE: Record<LiquidUpgrade, string> = { cap: "Cap", rate: "Rate" };

const OVERFLOW: Record<NonNullable<OverflowPlan["because"]>, string> = {
  equinoxTakesIt: "the Equinox upgrade takes what would run over",
  nothingRunsOver: "nothing would run over",
  capUnread:
    "whether one runs over is unknown, as the Save does not hold the whole cap",
  equinoxUnread:
    "whether one runs over is left alone, as the Save does not say the Equinox upgrade",
};

const levelsOf = (clicks: readonly StoredClick[]): number =>
  clicks.reduce((sum, { levels }) => sum + levels, 0);

export const liquidsRowText = (state: DayState): RowText => {
  if (state.kind !== "ready") {
    return idle(notPlanned(state));
  }
  const { stored, overflow } = state.day;
  const over =
    overflow.because === null
      ? overflow.spends
          .map(
            ({ liquid, upgrade, amount }) =>
              `${notateNumber(amount)} of ${liquidName(liquid)} would run over, so it goes into ${UPGRADE[upgrade]}`
          )
          .join(" · ")
      : OVERFLOW[overflow.because];
  if (stored.clicks.length > 0) {
    const cost = stored.clicks.reduce((sum, { clicks }) => sum + clicks, 0);
    return {
      now: `stored progress pays for ${count(levelsOf(stored.clicks), "level")}`,
      more: joined([`takes ${cost} liquid in all`, over]),
      isIdle: false,
    };
  }
  const none =
    stored.because === "unread"
      ? "the Save does not say all the stored progress"
      : "no stored progress to turn into levels";
  return overflow.spends.length > 0
    ? { now: over, more: none, isIdle: false }
    : idle(joined([none, over]));
};

/** Neither the cap nor the rate is whole in the Save, so this is a rough time. */
const fullText = ({ amount, cap, rate }: SavedLiquid): string => {
  if (amount >= cap.atLeast) {
    return "may be full";
  }
  return rate.atLeast > 0
    ? `about ${formatDurationHours((cap.atLeast - amount) / rate.atLeast)}`
    : UNKNOWN;
};

/** With one decimal while it is small, so that a slow one does not read as 0. */
const rateText = (rate: number): string =>
  rate < 100 ? String(Math.floor(rate * 10) / 10) : notateNumber(rate);

const storedText = (
  state: DayState,
  liquid: number,
  { capLevel, rateLevel }: SavedLiquid
): string => {
  if (state.kind !== "ready") {
    return notPlanned(state);
  }
  const clicks = state.day.stored.clicks.filter((one) => one.liquid === liquid);
  if (clicks.length === 0) {
    return [capLevel, rateLevel].some(
      ({ level, progress }) => level === null || progress === null
    )
      ? UNKNOWN
      : "nothing";
  }
  return clicks
    .map(
      ({ upgrade, levels }) =>
        `${count(levels, "level")} of ${UPGRADE[upgrade]}`
    )
    .join(", ");
};

export const LiquidsDetail = ({
  alchemy,
  state,
}: {
  alchemy: AlchemyData;
  state: DayState;
}) => (
  <section className="text-[10.5px]" data-part="liquids">
    <Heading note="The Save holds only a part of what makes the cap and the rate, so both are at least this and the time is rough.">
      Liquids
    </Heading>
    <Table
      heads={[
        "liquid",
        "held",
        "cap, at least",
        "an hour, at least",
        "full in",
        "Cap",
        "Rate",
        "stored progress pays for",
      ]}
    >
      {alchemy.liquids.map((liquid, i) => (
        <Row key={liquidName(i)}>
          <Cell>{i + 1}</Cell>
          {liquid === null || liquid === "locked" ? (
            <Cell span={7}>
              <span className="text-text-dim">
                {liquid === null ? UNKNOWN : "not open yet"}
              </span>
            </Cell>
          ) : (
            <>
              <Cell>{notateNumber(liquid.amount)}</Cell>
              <Cell>{notateNumber(liquid.cap.atLeast)}</Cell>
              <Cell>{rateText(liquid.rate.atLeast)}</Cell>
              <Cell>{fullText(liquid)}</Cell>
              <Cell>{liquid.capLevel.level ?? UNKNOWN}</Cell>
              <Cell>{liquid.rateLevel.level ?? UNKNOWN}</Cell>
              <Cell>{storedText(state, i, liquid)}</Cell>
            </>
          )}
        </Row>
      ))}
    </Table>
  </section>
);
