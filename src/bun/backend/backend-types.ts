import type { HsvColor } from "@/types/hsv";

export type { HsvColor } from "@/types/hsv";

// Base types
export type Point = {
  x: number;
  y: number;
};

export type ScreenOffset = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

// The old verbs' result shapes, kept for the backendCommand shim.

// Find command
export type FindRequest = {
  imagePath: string;
  timeoutMs?: number;
  intervalMs?: number;
  threshold?: number;
  offset?: ScreenOffset;
  debug?: boolean;
};

export type FindResponse = {
  matches: Point[];
  similarities?: number[];
};

// Find with debug command
export type FindWithDebugRequest = {
  imagePath: string;
  timeoutMs?: number;
  intervalMs?: number;
  threshold?: number;
  offset?: ScreenOffset;
};

export type Match = {
  point: Point;
  similarity: number;
};

export type FindWithDebugResponse = {
  matches: Match[];
  debugImagePath?: string | null;
};

// Find parallel command
export type FindParallelRequest = {
  imagePaths: string[];
  threshold: number;
  offset?: ScreenOffset;
  debug?: boolean;
};

export type FindParallelResponse = {
  results: Record<string, Point[]>;
  debugImagePaths?: Record<string, string | null>;
};

// Click command
export type ClickRequest = {
  point: Point;
  times?: number;
  interval?: number;
  holdTime?: number;
};

export type ClickResponse = {
  success: boolean;
};

// ClickMany command
export type ClickManyRequest = {
  points: Point[];
  interval: number;
  holdTime: number;
};

export type ClickManyResponse = {
  success: boolean;
};

// Drag command
export type DragRequest = {
  start: Point;
  end: Point;
  interval?: number;
  stepSize?: number;
  stepDelay?: number;
  holdTime?: number;
  instant?: boolean;
};

export type DragResponse = {
  success: boolean;
};

// Drag repeat command
export type DragRepeatRequest = {
  start: Point;
  end: Point;
  durationSeconds: number;
  stepSize?: number;
  stepDelay?: number;
  holdTime?: number;
};

export type DragRepeatResponse = {
  success: boolean;
};

// Stop command
export type StopRequest = Record<string, never>;

export type StopResponse = {
  success: boolean;
};

// KeyPress command
export type KeyPressRequest = {
  key: number;
  holdTime?: number;
};

export type KeyPressResponse = {
  success: boolean;
};

// Scroll command
export type ScrollRequest = {
  delta: number;
  point: Point;
  times?: number;
  interval?: number;
};

export type ScrollResponse = {
  success: boolean;
};

// ReadRegions command
export type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type RegionResult = {
  regionIndex: number;
  match: string | null;
  similarity: number;
  nonZeroPixels: number;
  debugImagePath: string | null;
};

export type ReadRegionsRequest = {
  regions: Rect[];
  hsvLower: HsvColor;
  hsvUpper: HsvColor;
  templates: string[];
  threshold?: number;
  debug?: boolean;
};

export type ReadRegionsResponse = {
  results: RegionResult[];
};

// CaptureHsvScreen command
export type CaptureHsvScreenRequest = {
  hsvLower: HsvColor;
  hsvUpper: HsvColor;
};

export type CaptureHsvScreenResponse = {
  savedPath: string;
};

// FindHSV command
export type FindHSVRequest = {
  imagePath: string;
  hsvLower: HsvColor;
  hsvUpper: HsvColor;
  timeoutMs?: number;
  intervalMs?: number;
  threshold?: number;
  offset?: ScreenOffset;
  debug?: boolean;
};

export type FindHSVResponse = {
  matches: Point[];
  similarities?: number[];
};

// FindHSVParallel command
export type FindHSVParallelRequest = {
  imagePaths: string[];
  hsvLower: HsvColor;
  hsvUpper: HsvColor;
  threshold: number;
  offset?: ScreenOffset;
  debug?: boolean;
};

export type FindHSVParallelResponse = {
  results: Record<string, Point[]>;
  debugImagePaths?: Record<string, string | null>;
};
