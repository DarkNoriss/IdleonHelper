import type { ReactNode } from "react";
import type { ConstructionJob } from "@/shared/construction/due";

/** A row's button, and beside it what a press does. */
export const ActionLine = ({
  job,
  button,
  children,
}: {
  job: ConstructionJob;
  button: ReactNode;
  children: ReactNode;
}) => (
  <div
    className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]"
    data-action={job}
  >
    {button}
    <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
      {children}
    </span>
  </div>
);
