import { Block } from "@/components/terminal/block";
import { QuickTile, type TileMark } from "@/components/terminal/quick-tile";
import {
  BubbleIcon,
  CogIcon,
  SpiceIcon,
  type TileIcon,
} from "@/components/terminal/tile-icons";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import type {
  Daily,
  DailyAllowance,
  ShakerUses,
  SmallCogsLost,
} from "@/shared/daily-allowance";
import { shakerName } from "@/shared/sushi/shakers";
import type { NavigationPage } from "../page-ids";

type DailyTile = {
  label: string;
  desc: string;
  page: NavigationPage;
  mark?: TileMark | undefined;
};

/** The tiles for what is still to do today. `msToReset` is null when the Save
 *  does not say. */
export const dailyTiles = (
  { allowances, smallCogs, shakers }: Daily,
  msToReset: number | null
): DailyTile[] => {
  const tiles: DailyTile[] = [];
  const left = (name: (typeof allowances)[number]["allowance"]) =>
    allowances.find(({ allowance, left: n }) => allowance === name && n > 0);

  const kills = left("gemBossKills");
  if (kills) {
    tiles.push({
      label: "boss-farmer",
      desc: `${kills.left} gem-boss kills available today`,
      page: kills.page,
    });
  }

  const upgrades = left("particleUpgrades");
  if (upgrades) {
    tiles.push({
      label: "alchemy",
      desc: [
        `${upgrades.left} Particle ${upgrades.left === 1 ? "upgrade" : "upgrades"} left today`,
        ...particlesBlockedText(upgrades.blockedBy),
        ...resetText(msToReset),
      ].join(", "),
      page: upgrades.page,
      mark: usedMark(upgrades, BubbleIcon, "used"),
    });
  }

  const jewelCogs = left("jewelCogs");
  const parts: string[] = [];
  let cogMark: TileMark | undefined;
  if (jewelCogs && jewelCogs.blockedBy !== "tooFewWaiting") {
    parts.push(
      `${jewelCogs.left} Jewel ${jewelCogs.left === 1 ? "Cog" : "Cogs"} left today`
    );
    cogMark = usedMark(jewelCogs, CogIcon, "collected");
    if (jewelCogs.blockedBy === "noFreeSparePlace") {
      parts.push("no free spare place");
    }
  }
  // "No free spare place" already says that the Small cogs find none.
  if (smallCogs && (parts.length === 0 || smallCogs.room > 0)) {
    parts.push(smallCogsText(smallCogs));
  }
  if (parts.length > 0) {
    tiles.push({
      label: "construction",
      desc: [...parts, ...resetText(msToReset)].join(", "),
      page: "world3/construction",
      mark: cogMark,
    });
  }

  const tries = left("minehead");
  if (tries) {
    tiles.push({
      label: "minehead",
      desc: [
        `${tries.left} daily ${tries.left === 1 ? "try" : "tries"} left`,
        ...resetText(msToReset),
      ].join(", "),
      page: tries.page,
    });
  }

  if (shakers) {
    tiles.push(shakerTile(shakers));
  }
  return tiles;
};

/** Shaker uses stack and are never lost, so the tile names no reset. */
const shakerTile = (shakers: ShakerUses[]): DailyTile => {
  const waiting = shakers.reduce((sum, { uses }) => sum + uses, 0);
  return {
    label: "sushi-station",
    desc: `${waiting} Shaker ${waiting === 1 ? "use" : "uses"} waiting`,
    page: "world7/sushi-station",
    mark: {
      icon: SpiceIcon,
      hint: shakers
        .map(({ kind, uses }) => `${shakerName(kind)} ${uses}`)
        .join(", "),
    },
  };
};

/** The icon of a Daily allowance and how many of the day's were used, as in
 *  "2/5 collected". None when the account has none of it, or when its number a
 *  day is not known or cannot be right. */
const usedMark = (
  { left, aDay }: DailyAllowance,
  icon: TileIcon,
  used: string
): TileMark | undefined =>
  aDay && left <= aDay
    ? { icon, hint: `${aDay - left}/${aDay} ${used}` }
    : undefined;

/** Said only when not one of them can be used. */
const particlesBlockedText = (
  blockedBy: DailyAllowance["blockedBy"]
): string[] => {
  switch (blockedBy) {
    case "tooFewParticles":
      return ["too few particles"];
    case "tooLittleLiquid":
      return ["too little liquid"];
    case "noOpenBubble":
      return ["no bubble dear enough"];
    default:
      return [];
  }
};

const smallCogsText = ({ coming, room }: SmallCogsLost): string => {
  const cogs = coming === 1 ? "Small cog" : `${coming} Small cogs`;
  return room === 0
    ? `no room for the next ${cogs}`
    : `room for only ${room} of the next ${cogs}`;
};

const resetText = (msToReset: number | null): string[] => {
  if (msToReset === null) {
    return [];
  }
  return [
    msToReset > 0
      ? `about ${hoursAndMinutes(msToReset / 1000)} to the reset`
      : "the daily reset may have passed since this Save",
  ];
};

type DailyBlockProps = {
  daily: Daily | null;
  open: (page: NavigationPage) => void;
};

export const DailyBlock = ({ daily, open }: DailyBlockProps) => {
  // Every entry is lost at the same daily reset.
  const lostAt =
    daily?.allowances[0]?.lostAt ?? daily?.smallCogs?.lostAt ?? null;
  const sinceReset = useTickingAge(lostAt);
  const tiles = daily
    ? dailyTiles(daily, sinceReset === null ? null : -sinceReset)
    : [];
  if (tiles.length === 0) {
    return null;
  }
  return (
    <Block tag="alerts" title="daily">
      <div className="grid grid-cols-3 gap-1.5">
        {tiles.map(({ label, desc, page, mark }) => (
          <QuickTile
            desc={desc}
            key={label}
            label={label}
            mark={mark}
            onClick={() => open(page)}
          />
        ))}
      </div>
    </Block>
  );
};
