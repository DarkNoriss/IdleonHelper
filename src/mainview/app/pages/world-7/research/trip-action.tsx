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
  const now =
    trip.noTrip === null
      ? "takes the active character off its map, and rolls until none is left. It stays on the last map, with AUTO off"
      : trip.noTrip === "rolls-unknown" && trip.isKept
        ? "whether there is anything to do now is not known until a new Save comes"
        : `nothing to do now: ${NO_TRIP_TEXT[trip.noTrip]}`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]">
      {button}
      <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
        {now}
        {notSeenOn.length > 0 && (
          <span className="block text-warn">
            a trip today got no roll on {notSeenOn.join(", ")}
          </span>
        )}
      </span>
    </div>
  );
};
