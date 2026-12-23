// The Research session on the page: its first forecast is kept (#421), so that
// what Research Auto earned can be compared with it.
import { useEffect, useState } from "react";
import { useMainState } from "@/hooks/use-main-state";
import { rpc } from "@/lib/rpc";
import type { ReadyForecast } from "./daily-forecast";
import { researchSessionOf } from "./session-id";

/** Takes the forecast the page shows, null for none. The main process keeps only the first
 *  one of a session. */
export const useFirstForecast = (): ((shown: ReadyForecast | null) => void) => {
  const [shown, setShown] = useState<ReadyForecast | null>(null);
  const queue = useMainState("queue");
  const sessionId = researchSessionOf(queue?.queue ?? []);

  useEffect(() => {
    if (sessionId === null || shown === null) {
      return;
    }
    rpc.request
      .researchForecastKeep({
        sessionId,
        forecast: { ...shown.forecast, savedAt: shown.savedAt },
      })
      .catch((error: unknown) => {
        console.error("Failed to keep the Research forecast:", error);
      });
  }, [sessionId, shown]);

  return setShown;
};
