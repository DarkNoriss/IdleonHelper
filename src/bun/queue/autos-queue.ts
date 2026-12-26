// The Queue engine with the kept Autos and the Daily Auto told of what the
// player does to it (ADR 0091). The app and the Daily Auto's tests both build
// their Queue here, so what is not wired fails a test.

import type { DailyAuto } from "../daily-auto/daily-auto";
import {
  createQueueEngine,
  type QueueEngine,
  type QueueEngineDeps,
} from "./engine";
import type { createKeptAutos } from "./kept-autos";

type Wired = "isHeld" | "isDayPlaying" | "onPanic" | "onRemoved" | "onCleared";

type Autos = {
  /** Null while nothing is kept. */
  kept: () => Pick<
    ReturnType<typeof createKeptAutos>,
    "turnedOff" | "forgetLost"
  > | null;
  /** Null before the app start has made it. */
  daily: () => Pick<
    DailyAuto,
    "isHeld" | "isPlaying" | "panic" | "takenOut" | "queueCleared"
  > | null;
};

export const createAutosQueue = (
  deps: Omit<QueueEngineDeps, Wired>,
  { kept, daily }: Autos
): QueueEngine => {
  const engine: QueueEngine = createQueueEngine({
    ...deps,
    isHeld: (item) => daily()?.isHeld(item) ?? false,
    isDayPlaying: () => daily()?.isPlaying() ?? false,
    onPanic: () => daily()?.panic(),
    onRemoved: (item) => {
      if (engine.isAuto(item)) {
        kept()?.turnedOff(item.scriptId);
        daily()?.takenOut(item.scriptId);
      }
    },
    onCleared: () => {
      kept()?.forgetLost();
      daily()?.queueCleared();
    },
  });
  return engine;
};
