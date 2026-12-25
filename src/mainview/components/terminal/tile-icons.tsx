import type { ComponentType } from "react";

/** A picture for a tile's `mark`, in the theme's colours. */
export type TileIcon = ComponentType;

/** A shaker: a cap with three holes on a body. */
export const SpiceIcon: TileIcon = () => (
  <svg
    aria-hidden="true"
    className="shrink-0 text-primary"
    fill="none"
    height={12}
    stroke="currentColor"
    viewBox="0 0 16 16"
    width={12}
  >
    <path d="M5 6.5h6l1 8H4z" strokeLinejoin="round" strokeWidth={1.5} />
    <path
      d="M4.75 6.5a3.25 3.25 0 0 1 6.5 0"
      strokeLinejoin="round"
      strokeWidth={1.5}
    />
    <path
      d="M6.5 5h.01M8 4h.01M9.5 5h.01"
      strokeLinecap="round"
      strokeWidth={1.25}
    />
  </svg>
);

/** A bubble with a glint, and a small one beside it. */
export const BubbleIcon: TileIcon = () => (
  <svg
    aria-hidden="true"
    className="shrink-0 text-primary"
    fill="none"
    height={12}
    stroke="currentColor"
    viewBox="0 0 16 16"
    width={12}
  >
    <circle cx={6.5} cy={9.5} r={5} strokeWidth={1.5} />
    <path d="M4 9.5A2.5 2.5 0 0 1 6.5 7" strokeLinecap="round" />
    <circle cx={13} cy={3} r={1.75} strokeWidth={1.25} />
  </svg>
);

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
