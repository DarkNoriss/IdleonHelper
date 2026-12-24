import type { ComponentType } from "react";

/** A picture for a tile's `mark`, in the theme's colours. */
export type TileIcon = ComponentType;

export const CogIcon: TileIcon = () => (
  <svg
    aria-hidden="true"
    className="shrink-0 text-primary"
    fill="none"
    height={12}
    stroke="currentColor"
    viewBox="0 0 16 16"
    width={12}
  >
    <circle cx={8} cy={8} r={4.25} strokeWidth={2.5} />
    {/* Eight teeth: dashes of a wider ring, 1/16 of its length each. */}
    <circle
      cx={8}
      cy={8}
      pathLength={16}
      r={6.5}
      strokeDasharray="1 1"
      strokeWidth={2.5}
    />
  </svg>
);
