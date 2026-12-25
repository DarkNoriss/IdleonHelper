import type { ReactNode } from "react";
import { PageHead } from "@/components/terminal/page-head";
import type { UnfinishedMineheadGame } from "@/types/scripts";
import { UnfinishedNotice } from "./unfinished-notice";

type PageTopProps = {
  game: UnfinishedMineheadGame | null;
  /** The button of the `finish` mode. */
  finish: (look: "main" | "secondary") => ReactNode;
};

/** The title with a small `finish`, always: a game the player began is unknown
 *  to the app until a Script has looked at the screen, and the mode does
 *  nothing when none stands. A known game has its notice as well. */
export const PageTop = ({ game, finish }: PageTopProps) => (
  <>
    <PageHead
      actions={
        <span title="Plays an unfinished game to its end. Does nothing when none stands">
          {finish("secondary")}
        </span>
      }
      path="world-7 / minehead"
      title="minehead"
    />
    <UnfinishedNotice game={game}>{finish("main")}</UnfinishedNotice>
  </>
);
