import { useState } from "react";
import { useMainState } from "@/hooks/use-main-state";
import { rpc } from "@/lib/rpc";
import { errorMessage } from "@/shared/error-message";
import { stopOffer } from "./stop-auto";
import { StopAutoView } from "./stop-auto-view";

/** The stop of Auto beside the mode buttons. */
export const StopAutoButton = () => {
  const queue = useMainState("queue");
  const [error, setError] = useState<string | null>(null);

  const stop = async (itemId: string) => {
    setError(null);
    try {
      await rpc.request.queueLastRun({ itemId, args: ["last"] });
    } catch (err) {
      setError(errorMessage(err, "Auto was not asked to stop"));
    }
  };

  return (
    <StopAutoView
      error={error}
      offer={stopOffer(queue?.queue ?? [])}
      onStop={stop}
    />
  );
};
