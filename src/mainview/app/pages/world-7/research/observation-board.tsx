import { cn } from "@/lib/utils";
import type { LensKind } from "@/types/research";
import type { ObservationGlance } from "./glance";
import { lensName } from "./words";

const LENS_LOOK: Record<LensKind, { letter: string; tone: string }> = {
  magnifyingGlass: { letter: "G", tone: "border-[#e07a5f] text-[#f0a48f]" },
  opticalMonocle: { letter: "M", tone: "border-[#6fa8d6] text-[#9cc8ea]" },
  kaleidoscope: { letter: "K", tone: "border-[#e0c05a] text-[#eed98f]" },
};
const KINDS = Object.keys(LENS_LOOK) as LensKind[];

const LensChip = ({ kind }: { kind: LensKind | null }) => {
  const look = kind === null ? null : LENS_LOOK[kind];
  return (
    <span
      className={cn(
        "inline-flex h-[17px] w-[17px] items-center justify-center rounded-full border text-[9px] leading-none font-bold",
        look?.tone ?? "border-border text-text-dim"
      )}
      title={lensName(kind)}
    >
      {look?.letter ?? "?"}
    </span>
  );
};

const Tile = ({ tile, roll }: { tile: ObservationGlance; roll?: number }) => {
  const { name, found, open, insightLevel, insightProgress, lenses } = tile;
  const missing = open === true && !found;
  const state = found
    ? `Insight ${insightLevel}, ${Math.floor(insightProgress * 100)}% to the next`
    : missing
      ? `not found, needs a roll of ${roll} or more`
      : "not found";
  return (
    <div
      className={cn(
        "flex h-[62px] min-w-0 flex-col rounded-[3px] border bg-panel-2 px-1 py-0.5",
        missing ? "border-dashed border-warn/70" : "border-border-soft",
        open === false && "opacity-50"
      )}
      data-observation={tile.observation}
      title={`${name}: ${state}${open === false ? "; not open to the active character" : ""}`}
    >
      <span
        className={cn(
          "truncate text-[8.5px]",
          missing ? "text-warn" : "text-text-dim"
        )}
      >
        {name}
      </span>
      {!found ? (
        <span
          className={cn(
            "m-auto text-[10px]",
            missing ? "text-warn" : "text-text-dim"
          )}
        >
          {missing ? `roll ${roll}+` : "not found"}
        </span>
      ) : (
        <span className="flex items-center gap-1 text-[9px] text-text-dim">
          {insightLevel}
          <span className="h-[3px] flex-1 overflow-hidden rounded bg-border">
            <span
              className="block h-full bg-info"
              style={{ width: `${insightProgress * 100}%` }}
            />
          </span>
        </span>
      )}
      <span className="mt-auto flex flex-wrap gap-[2px]">
        {lenses.map((kind, k) => (
          <LensChip key={`${kind}${k}`} kind={kind} />
        ))}
      </span>
    </div>
  );
};

/** The Observations, 8 a row as on the Research screen, each with its Insight
 *  and the Lenses on it. */
export const ObservationBoard = ({
  observations,
  rolls,
}: {
  observations: readonly ObservationGlance[];
  /** The roll each missing Observation needs. */
  rolls: ReadonlyMap<number, number>;
}) => (
  <div className="flex flex-col gap-2 font-mono">
    <div className="grid grid-cols-8 gap-1">
      {observations.map((tile) => (
        <Tile
          key={tile.observation}
          roll={rolls.get(tile.observation)}
          tile={tile}
        />
      ))}
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-text-dim">
      {KINDS.map((kind) => (
        <span className="flex items-center gap-1" key={kind}>
          <LensChip kind={kind} /> {lensName(kind)}
        </span>
      ))}
      <span>number and bar: Insight</span>
    </div>
  </div>
);
