import { useEffect, useState } from "react";
import { onMessage, rpc } from "@/lib/rpc";
import type { ResearchCycleLine } from "@/shared/research/cycle-summary";
import { joinCycles } from "./auto-view";

/** The last Research Cycles, kept current as they end. */
export const useResearchCycles = (): readonly ResearchCycleLine[] => {
  const [cycles, setCycles] = useState<readonly ResearchCycleLine[]>([]);
  useEffect(() => {
    let live = true;
    rpc.request.researchCyclesList().then(
      (kept) => {
        if (live) {
          setCycles((now) => joinCycles(now, kept));
        }
      },
      (error: unknown) => {
        console.error("Failed to read the past Research Cycles:", error);
      }
    );
    const off = onMessage("researchCycleAdded", (added) =>
      setCycles((now) => joinCycles(now, [added]))
    );
    return () => {
      live = false;
      off();
    };
  }, []);
  return cycles;
};
