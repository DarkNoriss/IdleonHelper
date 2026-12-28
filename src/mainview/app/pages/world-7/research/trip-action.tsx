import type { ReactNode } from "react";
import { JOB_LABELS } from "@/shared/research/job-labels";
import { NO_TRIP_TEXT } from "@/shared/research/trip";
import type { TripNow } from "./trip-now";

export const TRIP_LABEL = JOB_LABELS.observations;

/** The trip's button, what it does, and why it would do nothing now. The
 *  Script decides by the newest Save, so the button stays usable. */
export const TripAction = ({
  trip,
  button,
}: {
  trip: TripNow;
  button: ReactNode;
}) => {
  const notSeenOn = trip.missing.flatMap(({ notOnTrip, map }) =>
    notOnTrip === "not-seen" && map !== null ? [map.name] : []
  );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]">
      {button}
      <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
        {trip.noTrip === null
          ? "takes the active character off its map, and rolls until none is left. It stays on the last map, with AUTO off"
          : `nothing to do now: ${NO_TRIP_TEXT[trip.noTrip]}`}
        {notSeenOn.length > 0 && (
          <span className="block text-warn">
            a trip today got no roll on {notSeenOn.join(", ")}
          </span>
        )}
      </span>
    </div>
  );
};
