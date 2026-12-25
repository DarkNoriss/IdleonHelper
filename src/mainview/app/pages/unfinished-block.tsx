// An unfinished Minehead game on the dashboard: no other Script works until it
// is played to its end (ADR 0075).
import { Block } from "@/components/terminal/block";
import { QuickTile } from "@/components/terminal/quick-tile";
import { leftText } from "@/lib/unfinished-game";
import type { UnfinishedMineheadGame } from "@/types/scripts";
import type { NavigationPage } from "../page-ids";

type UnfinishedBlockProps = {
  game: UnfinishedMineheadGame | null;
  open: (page: NavigationPage) => void;
};

export const UnfinishedBlock = ({ game, open }: UnfinishedBlockProps) => {
  if (game === null) {
    return null;
  }
  const left = leftText(game);
  return (
    <Block tag="alerts" title="unfinished game">
      <div className="grid grid-cols-3 gap-1.5">
        <QuickTile
          desc={`${left === null ? "" : `${left}, `}blocks every other script`}
          label="minehead"
          onClick={() => open("world7/minehead")}
        />
      </div>
    </Block>
  );
};
