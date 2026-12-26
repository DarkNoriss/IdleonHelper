// Liquids: how full they are, and what goes into their Cap and Rate levels.
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import {
  MOST_LIQUID_A_CLICK,
  type StoredClick,
} from "@/shared/alchemy/liquid-jobs";
import {
  LIQUID_UPGRADE,
  OVERFLOW_BECAUSE,
  STORED_BECAUSE,
} from "@/shared/alchemy/liquid-words";
import type { AlchemySettings } from "@/shared/alchemy/settings";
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
              `${notateNumber(amount)} of ${liquidName(liquid)} would run over, so it goes into ${LIQUID_UPGRADE[upgrade]}`
          )
          .join(" · ")
      : OVERFLOW_BECAUSE[overflow.because];
  if (stored.clicks.length > 0) {
    const clicked = stored.clicks.reduce((sum, { clicks }) => sum + clicks, 0);
    return {
      now: `stored progress pays for ${count(levelsOf(stored.clicks), "level")}`,
      more: joined([
        `takes at most ${clicked * MOST_LIQUID_A_CLICK} liquid in all`,
        over,
      ]),
      isIdle: false,
    };
  }
  const none = STORED_BECAUSE[stored.because ?? "noneStored"];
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
        `${count(levels, "level")} of ${LIQUID_UPGRADE[upgrade]}`
    )
    .join(", ");
};

export const LiquidsDetail = ({
  alchemy,
  settings: { poursOverflow },
  onSettings,
  state,
}: {
  alchemy: AlchemyData;
  settings: AlchemySettings;
  onSettings: (patch: Partial<AlchemySettings>) => void;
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
    <div className="mt-2" data-part="settings">
      <TermCheckbox
        checked={poursOverflow}
        label="put liquid that would run over into Cap and Rate"
        onChange={(isOn) => onSettings({ poursOverflow: isOn })}
      />
      <div className="text-[10px] leading-[1.5] text-text-muted">
        Only while less than 1,000 of it is held, as the game shows more too
        coarsely to check a click. Not seen in the game yet
      </div>
    </div>
  </section>
);
