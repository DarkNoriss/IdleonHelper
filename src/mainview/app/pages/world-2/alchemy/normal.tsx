// Normal upgrades: those paid with materials.
import { type AlchemySettings, isPercent } from "@/shared/alchemy/settings";
import type { NormalGlance } from "./day-glance";
import { Cell, Heading, NumberInput, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import {
  count,
  idle,
  joined,
  levelText,
  liquidsOf,
  liquidsText,
  materialText,
  NOT_BOUGHT,
  PLANNING,
  type RowText,
  STOPPED,
  timesText,
} from "./words";

const tagsText = ({ tags, tagsPrice }: NormalGlance): string =>
  tags === 0
    ? ""
    : `${count(tags, "Bargain Tag")} for ${tagsPrice.toLocaleString("en-US")} each of liquids 2 and 3`;

export const normalText = (state: DayState): RowText => {
  if (state.kind !== "ready") {
    return idle(
      state.kind === "planning" ? PLANNING : "they could not be planned"
    );
  }
  const { normal } = state.day;
  const { raised, stopped, notBought } = normal;
  if (raised.length === 0) {
    const [most] = notBought;
    return idle(
      stopped
        ? STOPPED[stopped]
        : most
          ? `none to buy; most often: ${NOT_BOUGHT[most.why]}`
          : "no Bubble is in the order yet"
    );
  }
  const upgrades = raised.reduce((sum, one) => sum + one.upgrades, 0);
  return {
    now: `${count(upgrades, "upgrade")} for ${count(raised.length, "Bubble")}`,
    more: joined([
      tagsText(normal),
      stopped ? `then it stops: ${STOPPED[stopped]}` : "",
    ]),
    isIdle: false,
  };
};

const Bought = ({ normal }: { normal: NormalGlance }) => (
  <section data-part="bought">
    <Heading note="Each at the full 90% off, and only when that makes it less than 100M.">
      What would be bought
    </Heading>
    <Table heads={["Bubble", "upgrades", "level", "its value", "takes"]}>
      {normal.raised.map((row) => (
        <Row key={row.flatIndex}>
          <Cell>{row.name}</Cell>
          <Cell>{row.upgrades}</Cell>
          <Cell>
            {levelText(row.from)} → {levelText(row.to)}
          </Cell>
          <Cell>{timesText(row.gain)}</Cell>
          <Cell>
            {joined(
              [
                row.material ? materialText(row.material) : "",
                liquidsText(row.liquids),
              ],
              ", "
            )}
          </Cell>
        </Row>
      ))}
    </Table>
    <div className="mt-1 text-text-dim">
      {joined([
        `the upgrades take ${liquidsText(liquidsOf(normal.raised))}`,
        tagsText(normal),
      ])}
    </div>
  </section>
);

export const NormalDetail = ({
  settings: { stopAt, mostOfHeld },
  onSettings,
  state,
}: {
  settings: AlchemySettings;
  onSettings: (patch: Partial<AlchemySettings>) => void;
  state: DayState;
}) => {
  const normal = state.kind === "ready" ? state.day.normal : null;
  return (
    <div className="flex flex-col gap-3 text-[10.5px]">
      <section className="flex flex-col gap-1.5" data-part="settings">
        <div className="flex items-center gap-1.5">
          <NumberInput
            isValid={isPercent}
            label="percent of the highest value"
            onChange={(next) => onSettings({ stopAt: next })}
            value={stopAt}
          />
          % of its highest value is where a Bubble without a goal stops
        </div>
        <div className="flex items-center gap-1.5">
          <NumberInput
            isValid={isPercent}
            label="percent of the material held"
            onChange={(next) => onSettings({ mostOfHeld: next })}
            value={mostOfHeld}
          />
          % of what is held of its material is the most one upgrade takes
        </div>
      </section>
      {normal && normal.raised.length > 0 && <Bought normal={normal} />}
      {normal && normal.notBought.length > 0 && (
        <section data-part="not-bought">
          <Heading>Why no more is bought</Heading>
          {normal.notBought.map(({ why, count: bubbles }) => (
            <div className="text-text-dim" key={why}>
              {count(bubbles, "Bubble")}: {NOT_BOUGHT[why]}
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
