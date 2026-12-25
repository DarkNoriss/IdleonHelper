// Why not one of the day's Particle upgrades can be used, kept off the render
// (ADR 0014): the tile shows its count at once and the reason joins it.
import { useEffect, useState } from "react";
import {
  type ParticlesBlockedBy,
  particleStockOf,
} from "@/shared/alchemy/particle-upgrades";
import {
  type AlchemySettings,
  settingsOf,
  wishesOf,
} from "@/shared/alchemy/settings";
import { useUiPrefsStore } from "@/store/ui-prefs";
import type { AlchemyData } from "@/types/alchemy";
import { dashboardBlockedReader } from "./particles-blocked-off-thread";

type Answer = {
  readonly alchemy: AlchemyData;
  readonly settings: AlchemySettings;
  readonly blockedBy: ParticlesBlockedBy | null;
};

/** The last answer, so coming back to the dashboard shows it at once. */
let last: Answer | null = null;

/** "unknown" until the answer for this Save and the Alchemy page's settings is there. */
export const useParticlesBlocked = (
  alchemy: AlchemyData | null
): ParticlesBlockedBy | null => {
  const settings = useUiPrefsStore((s) => s.alchemyAuto);
  const [answer, setAnswer] = useState(last);

  useEffect(() => {
    if (
      alchemy === null ||
      (last?.alchemy === alchemy && last.settings === settings)
    ) {
      return;
    }
    let live = true;
    dashboardBlockedReader()
      .ask({
        stock: particleStockOf(alchemy),
        wishes: wishesOf(settingsOf(settings)),
      })
      .then(
        (blockedBy) => {
          if (live) {
            last = { alchemy, settings, blockedBy };
            setAnswer(last);
          }
        },
        (error: unknown) => {
          console.error("Failed to weigh the Particle upgrades:", error);
        }
      );
    return () => {
      live = false;
    };
  }, [alchemy, settings]);

  return alchemy !== null &&
    answer?.alchemy === alchemy &&
    answer.settings === settings
    ? answer.blockedBy
    : "unknown";
};
