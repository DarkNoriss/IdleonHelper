import { cn } from "@/lib/utils";
import {
  doublerCounts,
  type DoublerRanking,
  type DoublerRow,
  type NoGainRow,
} from "@/shared/sushi/doublers";
import { upgradeNameOn } from "@/shared/sushi/upgrades";
import type { SushiStationData } from "@/types/sushi-station";
import { Panel } from "./panel";

export type DoublersState = {
  /** The latest ranking; while `pending`, the one before (null on the first). */
  readonly ranking: DoublerRanking | null;
  /** A ranking for the Save shown is on its way; not pending with none: it failed. */
  readonly pending: boolean;
};

const countText = ({ owned, placed, available }: Counts): string =>
  `${available} ${available === 1 ? "doubler" : "doublers"} available (${owned} owned, ${placed} placed)`;

type Counts = ReturnType<typeof doublerCounts>;

/** What the list below is when there is no Doubler to place. */
const noneText = ({ placed }: Counts): string =>
  placed === 0
    ? "None to place yet: this is where the first ones gain most."
    : "None left to place: this is where the next ones gain most.";

/** "Fuel Capacity I, II, III": names that differ only in their numeral share it. */
const joinNames = (names: readonly string[]): string => {
  const stems = new Map<string, string[]>();
  for (const name of names) {
    const [, stem, numeral] = /^(.*) ([IV]+)$/.exec(name) ?? [null, name, ""];
    stems.set(stem!, [...(stems.get(stem!) ?? []), numeral!]);
  }
  return [...stems]
    .map(([stem, numerals]) => `${stem} ${numerals.join(", ")}`.trim())
    .join(", ");
};

/** "Quickpay Fee (the game never reads its quantity); ...", one entry a reason. */
const noGainText = (rows: readonly NoGainRow[]): string => {
  const byReason = new Map<string, string[]>();
  for (const row of rows) {
    byReason.set(row.reason, [...(byReason.get(row.reason) ?? []), row.name]);
  }
  return [...byReason]
    .map(([reason, names]) => `${joinNames(names)} (${reason})`)
    .join("; ");
};

const Row = ({ row }: { row: DoublerRow }) => (
  <li
    className={cn(
      "flex gap-3 border-b border-border-soft px-3 py-2",
      row.place === null && "opacity-60"
    )}
    data-doubler-place={row.place ?? "locked"}
  >
    <span className="w-4 text-[12px] text-text-muted">{row.place ?? "·"}</span>
    <div className="min-w-0 flex-1">
      <div className="text-[12px] text-foreground">
        {row.name}{" "}
        <span className="text-text-dim">
          Lv {row.level}
          {row.scoredAt > row.level &&
            ` · counted at Lv ${row.scoredAt}: each level there costs under 15 min of bucks`}
        </span>
        {row.place === null && (
          <span className="ml-2 text-warn">needs Research {row.research}</span>
        )}
      </div>
      <div className="text-[10.5px] leading-[1.5] break-words text-text-dim">
        {row.reason}
        {row.note !== undefined && <div>{row.note}</div>}
      </div>
    </div>
  </li>
);

/**
 * The Doublers of the Save and where the next ones gain most (#383, ADR
 * 0053). Advice alone: the player places them. The counts paint at once, the
 * ranking comes from the worker.
 */
export const DoublersPanel = ({
  station,
  state: { ranking, pending },
  age,
}: {
  station: SushiStationData;
  state: DoublersState;
  age: string;
}) => {
  const counts = doublerCounts(station);
  return (
    <Panel
      aside={
        pending
          ? ranking === null
            ? "ranking…"
            : "ranking again…"
          : `as of the Save, ${age}`
      }
      title="doublers"
    >
      <div className="flex flex-col font-mono">
        <div className="border-b border-border-soft px-3 py-2">
          <div
            className={cn(
              "text-[12px]",
              counts.available > 0 ? "text-primary" : "text-foreground"
            )}
          >
            {countText(counts)}
          </div>
          <div className="text-[10.5px] leading-[1.5] text-text-dim">
            {counts.available === 0 && <div>{noneText(counts)}</div>}
            {counts.placed > 0 && (
              <div>
                placed on:{" "}
                {station.doubledUpgrades
                  .map((id) => upgradeNameOn(station, id))
                  .join(", ")}
              </div>
            )}
          </div>
        </div>
        {ranking === null ? (
          <div className="border-b border-border-soft px-3 py-2 text-[11px] text-text-dim">
            {pending
              ? "ranking…"
              : "could not rank the Doublers: see the logs page"}
          </div>
        ) : (
          <>
            {ranking.rows.length > 0 && (
              <ol className="flex flex-col">
                {ranking.rows.map((row) => (
                  <Row key={row.id} row={row} />
                ))}
              </ol>
            )}
            <div className="flex flex-col gap-1 px-3 pt-2 text-[10.5px] leading-[1.5] text-text-dim">
              {ranking.noGain.length > 0 && (
                <div>not worth one: {noGainText(ranking.noGain)}</div>
              )}
              {ranking.creations === "cooks" && (
                <div>
                  No full day of Cycle summaries: Knowledge is counted from
                  Cooks alone.
                </div>
              )}
            </div>
          </>
        )}
        <div className="px-3 py-2 text-[10.5px] leading-[1.5] text-text-dim">
          A placement is permanent. How Doublers work is read from the game's
          code and not yet seen working.
        </div>
      </div>
    </Panel>
  );
};
