import { useGameData } from "@/providers/game-data-provider";
import { useUiPrefsStore } from "@/store/ui-prefs.ts";
import { PrismaticBubbles } from "./prismatic-bubbles";

export const PrismaticBubblesTab = () => {
  const { alchemy } = useGameData();
  const showDone = useUiPrefsStore((s) => s.prismatic.showDone);
  const setPrismatic = useUiPrefsStore((s) => s.setPrismatic);

  return (
    <PrismaticBubbles
      alchemy={alchemy}
      onShowDoneChange={(next) => setPrismatic({ showDone: next })}
      showDone={showDone}
    />
  );
};
