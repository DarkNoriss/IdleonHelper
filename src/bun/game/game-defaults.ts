// Request defaults for every Game adapter, in one place (spec #192). Adapters
// fill missing options from here; scripts never hard-code them.

export const gameDefaults = {
  threshold: 0.925,
  waitFor: {
    timeoutMs: 5000,
    intervalMs: 50,
  },
  /** A single look is a wait that gives up after one poll. */
  look: {
    timeoutMs: 50,
    intervalMs: 50,
  },
  click: {
    times: 1,
    interval: 80,
    holdTime: 80,
  },
  drag: {
    stepSize: 6,
    stepDelay: 2,
  },
  scroll: {
    times: 1,
    interval: 100,
  },
  key: {
    holdTime: 50,
  },
  /**
   * Each request's deadline is the time its work needs (wait timeout, drag
   * duration, click timing) plus `baseMs` for capture and matching. The live
   * adapter waits `graceMs` more for the reply before failing with `timeout`.
   */
  deadline: {
    baseMs: 10_000,
    graceMs: 2000,
  },
} as const;

export type ClickPreset =
  | "0.5x"
  | "1x"
  | "1.25x"
  | "1.5x"
  | "1.75x"
  | "2x"
  | "3x"
  | "4x"
  | "8x"
  | "16x";

const PRESET_MULTIPLIERS: Record<ClickPreset, number> = {
  "0.5x": 0.5,
  "1x": 1,
  "1.25x": 1.25,
  "1.5x": 1.5,
  "1.75x": 1.75,
  "2x": 2,
  "3x": 3,
  "4x": 4,
  "8x": 8,
  "16x": 16,
};

export const getClickOptionsFromPreset = (
  preset: ClickPreset
): { interval: number; holdTime: number } => {
  const multiplier = PRESET_MULTIPLIERS[preset];
  return {
    interval: Math.round(gameDefaults.click.interval / multiplier),
    holdTime: Math.round(gameDefaults.click.holdTime / multiplier),
  };
};

export const getDragOptionsFromPreset = (
  preset: ClickPreset,
  instant = false
): { interval: number; holdTime: number; instant: boolean } => {
  const { interval, holdTime } = getClickOptionsFromPreset(preset);
  return { interval, holdTime, instant };
};
