// What waits for a resource the account is short of. Nothing of it is lost at
// the daily reset, so it stands apart from the daily block.
import { Block } from "@/components/terminal/block";
import { QuickTile } from "@/components/terminal/quick-tile";
import type { MissingSalt } from "@/parsers/missing-salts";
import type { NavigationPage } from "../page-ids";
import { missingSaltsText } from "./world-3/construction/jobs-words";

type MissingTile = { label: string; desc: string; page: NavigationPage };

export const missingTiles = (salts: MissingSalt[] | null): MissingTile[] =>
  salts && salts.length > 0
    ? [
        {
          label: "construction",
          desc: `salts missing for Building levels: ${missingSaltsText(salts)}`,
          page: "world3/construction",
        },
      ]
    : [];

type MissingBlockProps = {
  salts: MissingSalt[] | null;
  open: (page: NavigationPage) => void;
};

export const MissingBlock = ({ salts, open }: MissingBlockProps) => {
  const tiles = missingTiles(salts);
  return tiles.length === 0 ? null : (
    <Block tag="alerts" title="missing">
      <div className="grid grid-cols-3 gap-1.5">
        {tiles.map(({ label, desc, page }) => (
          <QuickTile
            desc={desc}
            key={label}
            label={label}
            onClick={() => open(page)}
          />
        ))}
      </div>
    </Block>
  );
};
