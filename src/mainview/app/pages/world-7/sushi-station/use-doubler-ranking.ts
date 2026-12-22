// The Doubler ranking, kept off the render (#383, ADR 0014): the panel paints
// its counts at once and the ranking lands when the planner thread answers.
import { useEffect, useState } from "react";
import type { DoublerRanking } from "@/shared/sushi/doublers";
import type { CycleHistory } from "@/shared/sushi/knowledge-rate";
import type { SushiStationData } from "@/types/sushi-station";
import type { DoublersState } from "./doublers-panel";
import { pagePlanner } from "./plan-off-thread";

/** A ranking with the inputs it was made for (null: ranking them failed). */
type Ranked = {
  readonly station: SushiStationData;
  readonly cycles: CycleHistory | undefined;
  readonly ranking: DoublerRanking | null;
};

/** The last ranking, so coming back to the page shows it while it is redone. */
let last: Ranked | null = null;

export const useDoublerRanking = (
  station: SushiStationData | null,
  cycles: CycleHistory | undefined
): DoublersState => {
  const [ranked, setRanked] = useState<Ranked | null>(() =>
    last !== null && last.station === station ? last : null
  );

  useEffect(() => {
    if (station === null) {
      return;
    }
    let live = true;
    const land = (ranking: DoublerRanking | null) => {
      last = { station, cycles, ranking };
      if (live) {
        setRanked(last);
      }
    };
    void pagePlanner()
      .rankDoublers({ station, cycles })
      .then(land, (error: unknown) => {
        console.error("Failed to rank the Doublers:", error);
        land(null);
      });
    return () => {
      live = false;
    };
  }, [station, cycles]);

  return {
    ranking: ranked?.ranking ?? null,
    pending:
      ranked === null || ranked.station !== station || ranked.cycles !== cycles,
  };
};
