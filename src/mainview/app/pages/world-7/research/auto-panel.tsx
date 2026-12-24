// Research Auto on the page (#420): start and stop, what it does now, and what
// the player should know of it.
import type { ReactNode } from "react";
import { Alert } from "@/components/terminal/alert";
import { Block } from "@/components/terminal/block";
import { useTickingAge } from "@/hooks/use-ticking-age";
import type { AutoView } from "./auto-view";
import { autoNotes, autoText } from "./auto-words";

export const AUTO_LABEL = "start Research Auto";

export const AutoPanel = ({
  auto,
  button,
}: {
  auto: AutoView;
  button: ReactNode;
}) => {
  const now = useTickingAge(0) ?? 0;
  return (
    <Block className="mb-0" tag="auto" title="research auto">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {button}
        <span className="min-w-[260px] flex-1 font-mono text-[11px] leading-[1.5] text-text-dim">
          {autoText(auto)}
        </span>
      </div>
      {autoNotes(auto, now).map(({ tone, text }) => (
        <Alert className="mt-2 mb-0" key={text} tone={tone}>
          {text}
        </Alert>
      ))}
    </Block>
  );
};
