// Pay 2 Win: the levels paid with coins.
import { notateNumber } from "@/lib/notateNumber";
import { COINS_BECAUSE, upgradeName } from "@/shared/alchemy/coin-words";
import type { PayToWinPlan } from "@/shared/alchemy/pay-to-win";
import { type AlchemySettings, isPercent } from "@/shared/alchemy/settings";
import type { AlchemyData } from "@/types/alchemy";
import { Cell, Heading, NumberInput, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import {
  count,
  idle,
  levelText,
  notPlanned,
  type RowText,
} from "./words";

const spentBy = ({ buys }: PayToWinPlan): number =>
  buys.reduce((sum, { coins }) => sum + coins, 0);

export const coinsText = (
  { coins }: AlchemyData,
  coinShare: number,
  state: DayState
): RowText => {
  if (state.kind !== "ready") {
    return idle(notPlanned(state));
  }
  const { payToWin } = state.day;
  const { because, buys, nextPrice } = payToWin;
  switch (because) {
    case "allHighest":
    case "levelsUnread":
    case "coinsUnread":
      return idle(COINS_BECAUSE[because]);
    case "overDailyShare":
      return idle(
        `the next level costs ${notateNumber(nextPrice ?? 0)} coins, more than ${coinShare}% of those held`
      );
    case null:
      return {
        now: `${count(
          buys.reduce((sum, { from, to }) => sum + to - from, 0),
          "level"
        )} for ${notateNumber(spentBy(payToWin))} coins`,
        more: `of ${notateNumber(coins ?? 0)} held, at most ${coinShare}% a day`,
        isIdle: false,
      };
    default:
      return because satisfies never;
  }
};

export const CoinsDetail = ({
  settings: { coinShare },
  onSettings,
  state,
}: {
  settings: AlchemySettings;
  onSettings: (patch: Partial<AlchemySettings>) => void;
  state: DayState;
}) => {
  const plan = state.kind === "ready" ? state.day.payToWin : null;
  return (
    <div className="flex flex-col gap-3 text-[10.5px]">
      <div className="flex items-center gap-1.5" data-part="settings">
        <NumberInput
          isValid={isPercent}
          label="percent of the coins a day"
          onChange={(next) => onSettings({ coinShare: next })}
          value={coinShare}
        />
        % of the coins held is the most a day takes
      </div>
      {plan && plan.buys.length > 0 && (
        <section data-part="coins">
          <Heading note="The cheapest next level first. Counted from the coins in the Save, as if nothing was spent today.">
            What would be bought
          </Heading>
          <Table heads={["upgrade", "level", "coins"]}>
            {plan.buys.map(({ upgrade, from, to, coins }) => (
              <Row key={upgradeName(upgrade)}>
                <Cell>{upgradeName(upgrade)}</Cell>
                <Cell>
                  {levelText(from)} → {levelText(to)}
                </Cell>
                <Cell>{notateNumber(coins)}</Cell>
              </Row>
            ))}
          </Table>
          {plan.nextPrice !== null && (
            <div className="mt-1 text-text-dim">
              the next level after them costs {notateNumber(plan.nextPrice)}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
