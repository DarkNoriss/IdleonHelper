// Particle upgrades: the day's, then the Bubble goals and the Bubble order.
import { notateNumber } from "@/lib/notateNumber";
import { flatLevels } from "@/shared/alchemy/bubble-order";
import type { AlchemySettings } from "@/shared/alchemy/settings";
import type { AlchemyData } from "@/types/alchemy";
import type { ParticlesGlance } from "./day-glance";
import { Goals } from "./goals";
import { OrderTable } from "./order-table";
import { Cell, Heading, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import {
  count,
  idle,
  joined,
  levelText,
  liquidsOf,
  liquidsText,
  PLANNING,
  type RowText,
  timesText,
  UNUSED,
} from "./words";

const unusedText = ({
  count: left,
  because,
  shortLiquids,
}: NonNullable<ParticlesGlance["unused"]>): string => {
  const which =
    because === "tooLittleLiquid" && shortLiquids.length > 0
      ? ` (${shortLiquids.map((one) => `liquid ${one + 1}`).join(", ")})`
      : "";
  return `${left} ${left === 1 ? "stays" : "stay"} unused: ${UNUSED[because]}${which}`;
};

export const particlesText = (
  { boron, particleUpgradesLeft: left }: AlchemyData,
  state: DayState
): RowText => {
  if (boron !== null && boron < 1) {
    return idle("not open yet: they come with the atom Boron");
  }
  if (left === null || boron === null) {
    return idle("the Save does not say how many are left today");
  }
  if (left === 0) {
    return idle("none left today");
  }
  const now = `${left} left today`;
  if (state.kind !== "ready") {
    return {
      now,
      more: state.kind === "planning" ? PLANNING : "they could not be planned",
      isIdle: false,
    };
  }
  const { particles } = state.day;
  if (particles === null) {
    return idle(`${now}; the Save does not say enough to plan them`);
  }
  const { raised, unused } = particles;
  if (raised.length === 0) {
    return idle(joined([now, unused ? unusedText(unused) : ""]));
  }
  const used = raised.reduce((sum, { upgrades }) => sum + upgrades, 0);
  const taken = raised.reduce((sum, row) => sum + row.particles, 0);
  return {
    now: `${now}, ${used} of them for ${count(raised.length, "Bubble")}`,
    more: joined([
      `takes ${notateNumber(taken)} particles, ${liquidsText(liquidsOf(raised))}`,
      unused ? unusedText(unused) : "",
    ]),
    isIdle: false,
  };
};

const Today = ({ raised, unused }: ParticlesGlance) => (
  <section data-part="today">
    <Heading>Today's Particle upgrades</Heading>
    {raised.length > 0 && (
      <Table heads={["Bubble", "upgrades", "level", "its value", "takes"]}>
        {raised.map((row) => (
          <Row key={row.flatIndex}>
            <Cell>{row.name}</Cell>
            <Cell>{row.upgrades}</Cell>
            <Cell>
              {levelText(row.from)} → {levelText(row.to)}
            </Cell>
            <Cell>{timesText(row.gain)}</Cell>
            <Cell>
              {notateNumber(row.particles)} particles,{" "}
              {liquidsText(row.liquids)}
            </Cell>
          </Row>
        ))}
      </Table>
    )}
    {unused && (
      <div className="mt-1 text-[10.5px] text-text-dim">
        {unusedText(unused)}
      </div>
    )}
  </section>
);

export const ParticlesDetail = ({
  alchemy,
  settings: { goals, skippedBubbles },
  onSettings,
  state,
}: {
  alchemy: AlchemyData;
  settings: AlchemySettings;
  onSettings: (patch: Partial<AlchemySettings>) => void;
  state: DayState;
}) => {
  const today = state.kind === "ready" ? state.day.particles : null;
  return (
    <div className="flex flex-col gap-3">
      {today && (today.raised.length > 0 || today.unused) && (
        <Today {...today} />
      )}
      <Goals
        goals={goals}
        levels={flatLevels(alchemy.bubbleLevels)}
        onChange={(next) => onSettings({ goals: next })}
        skipped={skippedBubbles}
      />
      {state.kind === "ready" ? (
        <OrderTable
          day={state.day}
          onSkip={(flatIndex, skip) =>
            onSettings({
              skippedBubbles: skip
                ? [...skippedBubbles, flatIndex]
                : skippedBubbles.filter((one) => one !== flatIndex),
            })
          }
          skipped={skippedBubbles}
        />
      ) : (
        <div className="text-[10.5px] text-text-dim">
          Bubble order:{" "}
          {state.kind === "planning" ? PLANNING : "could not be worked out"}
        </div>
      )}
    </div>
  );
};
