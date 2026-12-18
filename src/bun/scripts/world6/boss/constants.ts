import type { HsvMatcher } from "../../../game/game";

export const W6_BOSS_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

export const BANNER_HEADER = "world6/boss/banner_header";
export const BANNER = "world6/boss/banner";
export const BANNER_RESET = "world6/boss/banner_reset";
export const BOSS_LINE = "world6/boss/boss_line";
export const EMPEROR = "world6/boss/emperor";

export const ENTER_POINT = { x: 220, y: 480 } as const;
export const EXIT_BUTTON_POINT = { x: 25, y: 480 } as const;
export const PORTAL_POINT = { x: 30, y: 420 } as const;

export const POST_ENTER_DELAY_MS = 3000;
export const POST_LINE_DELAY_MS = 3000;
export const POST_EXIT_DELAY_MS = 3000;
export const POST_PORTAL_DELAY_MS = 3000;

export const EMPEROR_POLL_MS = 250;
export const EMPEROR_DEAD_CONFIRMS = 20;
