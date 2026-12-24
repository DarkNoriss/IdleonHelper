import type { ReactNode } from "react";
import type { BuildingLevel } from "@/types/scripts";
import type { ConstructionGlance } from "./glance";
import type { LevelToPay } from "./jobs-glance";
import { buildingName } from "./jobs-words";
import { and, whole } from "./words";

export const BUILDINGS_LABEL = "finish, pay and fill the Build slots";

/** The button of the `buildings` mode with the levels it is to pay. */
export type BuildingsButton = (levels: readonly BuildingLevel[]) => ReactNode;

/** The salts of all the levels, by kind. */
const saltsText = (pay: readonly LevelToPay[]): string => {
  const sums = new Map<number, number>();
  for (const { price, salt } of pay) {
    sums.set(salt, (sums.get(salt) ?? 0) + price);
  }
  return and(
    [...sums]
      .sort(([a], [b]) => a - b)
      .map(([salt, amount]) => `${whole(amount)} of salt ${salt}`)
  );
};

const levelText = ({ building, level, price, salt }: LevelToPay): string =>
  `${buildingName(building)} to level ${level} (${whole(price)} of salt ${salt})`;

export const BuildingsAction = ({
  glance,
  button,
}: {
  glance: ConstructionGlance;
  button: BuildingsButton;
}) => {
  const { pay } = glance.jobs.buildings;
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]"
      data-action="buildings"
    >
      {button(pay.map(({ building, level }) => ({ building, level })))}
      <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
        {pay.length === 0 ? (
          "Pays nothing: no Unpaid level has its salts, by the Save. "
        ) : (
          <>
            <span className="text-foreground">
              Pays {saltsText(pay)}, gone for good:
            </span>{" "}
            {and(pay.map(levelText))}. It pays no other level.{" "}
          </>
        )}
        First it finishes every Full Building, and last it fills the Build slots
        by the Building order, the Trimmed ones first. It works from any map
      </span>
    </div>
  );
};
