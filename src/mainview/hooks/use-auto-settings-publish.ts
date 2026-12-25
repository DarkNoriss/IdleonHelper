import { useEffect } from "react";
import { rpc } from "@/lib/rpc";
import { settingsOf } from "@/shared/construction/settings";
import { ALL_JOBS as MINEHEAD_JOBS } from "@/shared/minehead/due";
import { ALL_JOBS as RESEARCH_JOBS } from "@/shared/research/due";
import { useUiPrefsStore } from "@/store/ui-prefs";
import type { ScriptMap } from "@/types/scripts";

const usePublish = (scriptId: keyof ScriptMap, settings: object): void => {
  const text = JSON.stringify(settings);
  useEffect(() => {
    void rpc.request.autoSettingsPublish({
      scriptId,
      settings: JSON.parse(text) as Record<string, unknown>,
    });
  }, [scriptId, text]);
};

/**
 * Tells the main process what the player set for each Auto, at the start and at
 * each change: the Due list goes by it while the Auto is off (#674), as the
 * Auto's page does.
 */
export const useAutoSettingsPublish = (): void => {
  const construction = useUiPrefsStore((s) => s.constructionAuto);
  const research = useUiPrefsStore((s) => s.researchAuto);
  const minehead = useUiPrefsStore((s) => s.mineheadAuto);
  usePublish("world3.construction.construction", settingsOf(construction));
  usePublish("world7.research.research", { ...RESEARCH_JOBS, ...research });
  usePublish("world7.minehead.minehead", { ...MINEHEAD_JOBS, ...minehead });
};
