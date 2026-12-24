import type { ReactNode } from "react";
import { Alert } from "@/components/terminal/alert";
import { leftText } from "@/lib/unfinished-game";
import type { UnfinishedMineheadGame } from "@/types/scripts";

type UnfinishedNoticeProps = {
  game: UnfinishedMineheadGame | null;
  /** The button that plays it to its end. */
  children?: ReactNode;
};

/** Nothing while no game stands, the button neither. */
export const UnfinishedNotice = ({ game, children }: UnfinishedNoticeProps) => {
  if (game === null) {
    return null;
  }
  const known = [
    ...(game.turn === null ? [] : [`Turn ${game.turn}`]),
    leftText(game) ?? "HP and lives not read yet",
  ].join(", ");
  return (
    <Alert className="flex items-center gap-3" tone="warn">
      <span className="min-w-0 flex-1">
        an unfinished game stands: {known}. it blocks every other script until
        it is won or lost. finish plays it to its end and does nothing more.
      </span>
      {children}
    </Alert>
  );
};
