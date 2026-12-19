import type { ReactNode } from "react";

/** One titled card of the Sushi Station page. */
export const Panel = ({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <div className="rounded-[5px] border border-border bg-panel">
    <div className="flex items-center gap-2 border-b border-border-soft px-3 py-1.5 font-mono text-[10.5px] text-foreground">
      <span className="text-primary">#</span>
      {title}
      {aside && (
        <span className="ml-auto text-[10px] text-text-muted">{aside}</span>
      )}
    </div>
    {children}
  </div>
);
