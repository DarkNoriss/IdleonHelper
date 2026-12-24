import type { ReactNode } from "react";
import type { LevelsToPay } from "@/shared/construction/buildings";
import type { BuildingLevel } from "@/types/scripts";
import { ActionLine } from "./action-line";
import type { ConstructionGlance } from "./glance";
import { buildingName } from "./jobs-words";
import { and, whole } from "./words";

export const BUILDINGS_LABEL = "finish, pay and fill the Build slots";

/** The button of the `buildings` mode with the levels it is to pay. */
export type BuildingsButton = (levels: readonly BuildingLevel[]) => ReactNode;

/** The salts of all the levels, by kind. */
const saltsText = (pay: readonly LevelsToPay[]): string => {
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

const levelText = ({
  building,
  level,
  levels,
  price,
  salt,
}: LevelsToPay): string =>
  `${buildingName(building)} to level ${level} (${levels > 1 ? `${levels} levels, ` : ""}${whole(price)} of salt ${salt})`;

export const BuildingsAction = ({
  glance,
  button,
}: {
  glance: ConstructionGlance;
  button: BuildingsButton;
}) => {
  const { pay } = glance.jobs.buildings;
  return (
    <ActionLine
      button={button(pay.map(({ building, level }) => ({ building, level })))}
      job="buildings"
    >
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
      First it finishes every Full Building. While one fills within a minute it
      waits, and takes the next level too. Last it fills the Build slots by the
      Building order, the Trimmed ones first. It works from any map
    </ActionLine>
  );
};
