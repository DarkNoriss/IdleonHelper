// The Cog hunt on the page (#668): its switch, its button, how far it is and
// why the last one ended.
import type { ReactNode } from "react";
import { Block } from "@/components/terminal/block";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import type { HuntView } from "./auto-view";
import { huntSwitchText, huntText } from "./hunt-words";

export const HUNT_LABEL = "start a Cog hunt";

export const HuntPanel = ({
  hunt,
  button,
}: {
  hunt: HuntView;
  button: ReactNode;
}) => (
  <Block className="mb-0" tag="hunt" title="cog hunt">
    <TermCheckbox
      checked={hunt.isSwitchedOn}
      className="mb-2"
      label={
        <span className="text-[10.5px] text-text-dim">
          {huntSwitchText(hunt.isSwitchedOn)}
        </span>
      }
      onChange={hunt.onSwitch}
    />
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {button}
      <span
        className="min-w-[260px] flex-1 font-mono text-[11px] leading-[1.5] text-text-dim"
        data-hunt=""
      >
        {huntText(hunt)}
      </span>
    </div>
  </Block>
);
