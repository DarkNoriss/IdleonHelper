import { useEffect, useState } from "react";
import { getMainState, onMessage } from "@/lib/rpc";
import type { AppState } from "@/types/scripts";

export function useMainState<K extends keyof AppState>(
  key: K
): AppState[K] | null {
  const [value, setValue] = useState<AppState[K] | null>(null);

  useEffect(() => {
    // Get, then subscribe, as before: a push that lands after the get wins.
    getMainState(key).then(setValue);
    return onMessage("stateChanged", (change) => {
      // `key` is generic here, so the union can't narrow to AppState[K].
      if (change.key === key) {
        setValue(change.value as AppState[K]);
      }
    });
  }, [key]);

  return value;
}
