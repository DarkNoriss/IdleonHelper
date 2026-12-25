// Minehead Auto on the page (#572): start and stop, what it does now, and when
// it comes back and why.
import type { ReactNode } from "react";
import { Alert } from "@/components/terminal/alert";
import { Block } from "@/components/terminal/block";
import type { AutoView } from "./auto-view";
import { autoText } from "./auto-words";

export const AutoPanel = ({
  auto,
  button,
}: {
  auto: AutoView;
  button: ReactNode;
}) => {
  const { isOn, state } = auto;
  return (
    <Block tag="auto" title="minehead auto">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {button}
        <span
          className="min-w-[260px] flex-1 font-mono text-[11px] leading-[1.5] text-text-dim"
          data-auto
        >
          {autoText(auto)}
          {state?.said != null && (
            <span className="block text-text-muted">{state.said}</span>
          )}
        </span>
      </div>
      {isOn && state?.failure != null && (
        <Alert className="mt-2 mb-0" tone="warn">
          {`The last Run went wrong, and it tries again: ${state.failure}`}
        </Alert>
      )}
    </Block>
  );
};
