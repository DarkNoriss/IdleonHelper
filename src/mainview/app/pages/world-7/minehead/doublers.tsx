import type { MineheadDoublerRanking } from "@/shared/minehead/doubler-ranking";
import type { Part } from "./plan-keeper";
import { moreText, partText, upgradeText } from "./plan-words";

const leftText = (left: number | null): string => {
  if (left === null) {
    return "How many you have to place is unknown: the Save does not tell";
  }
  return left === 0 ? "You have none to place" : `You have ${left} to place`;
};

const Ranking = ({ places, currencyRanked }: MineheadDoublerRanking) => (
  <>
    {places.length === 0 ? (
      <p>No Minehead upgrade has a level that one would double.</p>
    ) : (
      <ol className="my-1">
        {places.map(({ upgrade, gain, by }, i) => (
          <li className="flex gap-3" data-doubler={upgrade} key={upgrade}>
            <span className="w-5 text-right text-amber">{i + 1}</span>{" "}
            <span className="w-[180px] text-foreground">
              {upgradeText(upgrade)}
            </span>{" "}
            <span>
              {`${moreText(gain)} Strength${by === "currency" ? " after 30 days of buying" : ""}`}
            </span>
          </li>
        ))}
      </ol>
    )}
    {!currencyRanked && (
      <p>
        Upgrades that bring Mine Currency or lower costs are not ranked: your
        Mine Currency per hour is not known yet.
      </p>
    )}
  </>
);

/** Where the next Minehead Doublers gain most: the player's to place. */
export const Doublers = ({
  left,
  ranking,
}: {
  left: number | null;
  /** null when no plan can be made. */
  ranking: Part<MineheadDoublerRanking> | null;
}) => (
  <details
    className="rounded-[5px] border border-border bg-panel font-mono"
    data-doublers
    open
  >
    <summary className="cursor-pointer px-3 py-2.5 text-[12px] text-foreground">
      Left to you: Minehead Doublers
    </summary>
    <div className="px-4 pb-3 text-[11px] leading-[1.6] text-text-dim">
      <p>{`${leftText(left)}. The next ones gain most here:`}</p>
      {ranking?.kind === "ready" ? (
        <Ranking {...ranking.answer} />
      ) : (
        <p>
          {ranking === null
            ? "not known without a plan"
            : partText(ranking.kind)}
        </p>
      )}
      <p className="text-text-muted">
        This ranking is modelled by simulated games, with the list to buy
        bought, and was never checked in the game. A Minehead Doubler can never
        be taken back.
      </p>
    </div>
  </details>
);
