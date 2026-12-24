import { cn } from "@/lib/utils";
import type { MineheadGlance, UpgradeGlance } from "./glance";
import { UNKNOWN } from "./words";

const levelText = ({ level, cap }: UpgradeGlance): string => {
  if (level === null) {
    return UNKNOWN;
  }
  return cap === null ? String(level) : `${level} of ${cap}`;
};

const notes = ({ doubled, maxed, open, opensAt }: UpgradeGlance): string =>
  [
    open === false ? `opens at Research level ${opensAt}` : "",
    maxed ? "highest level" : "",
    doubled ? "counts twice: it holds a Minehead Doubler" : "",
  ]
    .filter((note) => note !== "")
    .join(" · ");

/** The row of the Minehead upgrades. The list to buy, its switch and its
 *  button come with the plan and its modes. */
export const Upgrades = ({ glance }: { glance: MineheadGlance }) => {
  const { upgrades, level } = glance;
  const open = upgrades.filter((upgrade) => upgrade.open).length;
  return (
    <details
      className="rounded-[5px] border border-border bg-panel font-mono"
      open
    >
      <summary className="cursor-pointer px-3 py-2.5 text-[12px] text-foreground">
        Minehead upgrades
        <span className="ml-3 text-[10.5px] text-text-dim">
          {level === null
            ? "which are open is unknown: the Save does not say the active character's Research level"
            : `${open} of ${upgrades.length} open at Research level ${level}`}
        </span>
      </summary>
      <table className="mx-4 my-3 text-[11px] text-text-dim">
        <thead>
          <tr className="text-left text-[10px] text-text-muted">
            <th className="w-[210px] font-normal">upgrade</th>
            <th className="w-[90px] font-normal">level</th>
            <th className="font-normal">note</th>
          </tr>
        </thead>
        <tbody>
          {upgrades.map((upgrade, i) => (
            <tr
              className={cn(upgrade.open === false && "opacity-60")}
              data-upgrade={i}
              key={upgrade.name}
            >
              <td className="py-0.5 text-foreground">{upgrade.name}</td>
              <td className="py-0.5">{levelText(upgrade)}</td>
              <td className="py-0.5">{notes(upgrade)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
};
