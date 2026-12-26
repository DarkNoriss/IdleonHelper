import { useState } from "react";
import { RunBtn } from "@/components/terminal";
import { useMainState } from "@/hooks/use-main-state";
import { useMinute } from "@/hooks/use-now";
import { rpc } from "@/lib/rpc";
import { errorMessage } from "@/shared/error-message";
import { isMode, SUSHI_SCRIPT_ID } from "./auto-item";
import { wayHomeOffer } from "./way-home";
import { WayHomeView } from "./way-home-view";

/** The way home beside the mode buttons. */
export const WayHomeButtons = () => {
  const queue = useMainState("queue");
  const left = useMainState("sushiLeft");
  const now = useMinute();
  const [error, setError] = useState<string | null>(null);

  const stopAtHome = async (itemId: string) => {
    setError(null);
    try {
      await rpc.request.queueLastRun({ itemId, args: ["last"] });
    } catch (err) {
      setError(errorMessage(err, "Auto was not asked to stop"));
    }
  };

  return (
    <WayHomeView
      error={error}
      homeButton={
        <RunBtn
          argsMatch={isMode("home")}
          getArgs={() => ["home"]}
          isDevDefault={false}
          label="home"
          scriptId={SUSHI_SCRIPT_ID}
          small
        />
      }
      offer={wayHomeOffer(queue?.queue ?? [], left, now)}
      onStopAtHome={stopAtHome}
    />
  );
};
