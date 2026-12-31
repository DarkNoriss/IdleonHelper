// A stand-in station whose drags land some time after they were sent, on a
// clock and in the order sent, as the game takes them. A read that waits for a
// change waits as the game's does.

import type { Game } from "../../../../game/game";

export type LateDrags = {
  clock: { t: number };
  /** The time a read takes, ms. */
  readMs: number;
  /** The time a drag takes, ms. */
  dragMs: number;
  /** How long after it was sent the n-th drag (from 1) lands, ms. */
  landsAfterMs: (n: number) => number;
};

export const withLateDrags = (
  base: Game,
  { clock, readMs, dragMs, landsAfterMs }: LateDrags
): { game: Game; landAll: () => Promise<void> } => {
  const flying: { at: number; land: () => Promise<void> }[] = [];
  let sent = 0;
  let lastLandsAt = 0;
  const landUntil = async (t: number): Promise<void> => {
    while (flying[0] !== undefined && flying[0].at <= t) {
      await flying.shift()!.land();
    }
  };
  return {
    game: {
      ...base,
      readSlots: async (request, options) => {
        const end = clock.t + (request.until?.timeoutMs ?? 0);
        clock.t += readMs;
        for (;;) {
          await landUntil(clock.t);
          const result = await base.readSlots(request, options);
          if (!result.timedOut || clock.t >= end) {
            return result;
          }
          // Nothing changes on screen before the next drag lands.
          clock.t = Math.max(
            clock.t + 1,
            Math.min(end, flying[0]?.at ?? Infinity)
          );
        }
      },
      drag: async (from, to, options) => {
        clock.t += dragMs;
        sent++;
        lastLandsAt = Math.max(lastLandsAt, clock.t + landsAfterMs(sent));
        flying.push({
          at: lastLandsAt,
          land: () => base.drag(from, to, options),
        });
      },
    },
    /** Lets every drag still on its way land. */
    landAll: () => landUntil(Infinity),
  };
};
