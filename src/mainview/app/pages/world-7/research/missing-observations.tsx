import type { ObservationMap } from "@/shared/research/maps";
import type { Point } from "@/shared/research/tables";
import type { NotOnTrip } from "@/shared/research/trip";
import type { MissingObservation } from "./glance";

const FRAME = { width: 960, height: 572 };

/** Where on the game's window the map's point is, with the world map open. */
const WorldMapPoint = ({ at }: { at: Point }) => (
  <svg
    className="h-[43px] w-[72px] shrink-0 rounded-[2px] border border-border bg-surface"
    viewBox={`0 0 ${FRAME.width} ${FRAME.height}`}
  >
    <title>{`its point on the world map: ${at.x} across and ${at.y} down, in a window of ${FRAME.width} x ${FRAME.height}`}</title>
    <path
      d={`M${at.x} 0V${FRAME.height}M0 ${at.y}H${FRAME.width}`}
      stroke="var(--border)"
      strokeWidth={8}
    />
    <circle cx={at.x} cy={at.y} fill="var(--amber)" r={38} />
  </svg>
);

const Place = ({ map }: { map: ObservationMap | null }) =>
  map === null ? (
    <span>map not known</span>
  ) : (
    <div className="flex items-center gap-2">
      {map.point !== null && <WorldMapPoint at={map.point} />}
      <div>
        <div className="text-foreground">
          {map.name}, World {map.world}
        </div>
        <div className="text-[10px]">
          {map.point === null
            ? `not on the world map: by the portal from ${map.portalFrom}`
            : `on the World ${map.world} map at ${map.point.x}, ${map.point.y}`}
        </div>
      </div>
    </div>
  );

const LEFT_OUT: Record<NotOnTrip, string> = {
  portal: "yours to find: a trip only goes to maps with a point",
  panel: "yours to find: its panel is behind the top of the game's window",
  closed: "the active character has not opened the way to it",
  "no-way": "the map it must come from is not open to the active character",
  "not-seen":
    "its sparkles did not come into view there today: not tried again before the reset",
};

/** Each missing Observation with the roll it needs and where to click it. */
export const MissingObservations = ({
  missing,
}: {
  missing: readonly MissingObservation[];
}) => (
  <div className="font-mono text-[11px] text-text-dim">
    <table className="w-full">
      <tbody>
        {missing.map(({ observation, name, roll, map, notOnTrip }) => (
          <tr
            className="border-b border-border-soft last:border-b-0"
            key={observation}
          >
            <td className="py-1.5 pr-3 text-foreground">{name}</td>
            <td className="pr-3">roll {roll} or more</td>
            <td className="py-1.5">
              <Place map={map} />
              {notOnTrip !== null && (
                <div className="text-[10px] text-warn">
                  left out: {LEFT_OUT[notOnTrip]}
                </div>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
