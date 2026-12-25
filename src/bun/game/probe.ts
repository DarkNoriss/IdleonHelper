// Probes (ADR 0006): Game calls an agent makes through the dev command
// server, each its own ad-hoc Run. A Probe answers what the wire answers, so a
// look also carries each Target's best score; the Game interface does not.
// Read Probes can work on a saved Frame file instead of the Game window, and
// `template` cuts a template PNG out of a Frame; neither is on the Game.

import type { Game, LookOptions, Sighting, Target, Targets } from "./game";
import type { TemplateRequest, TemplateResult } from "./protocol";

export type { TemplateRequest, TemplateResult } from "./protocol";

/** Each Probe op and whether it sends input to the Game window. */
const PROBE_OPS = {
  snapshot: "read",
  look: "read",
  classify: "read",
  readSlots: "read",
  readText: "read",
  readTexts: "read",
  template: "read",
  click: "input",
  drag: "input",
  key: "input",
  scroll: "input",
  hover: "input",
} as const;

export type ProbeOp = keyof typeof PROBE_OPS;

export const isProbeOp = (op: string): op is ProbeOp =>
  Object.hasOwn(PROBE_OPS, op);

/** Input Probes are refused while a Run that is not a Probe is in progress. */
export const isInputProbe = (op: ProbeOp): boolean => PROBE_OPS[op] === "input";

/**
 * How a Probe Run reads the Game window: `frame` is the absolute path of a
 * saved Frame PNG that look, classify, readSlots, readText, readTexts,
 * snapshot and template read instead of capturing the window. Input Probes cannot take one.
 */
export type ProbeOptions = { frame?: string };

/**
 * A look as a Probe answers it: the Sightings and each Target's best score
 * (even below the threshold), both in the Target's form (one Target answered
 * unwrapped, named Targets by name), and the annotated Frames for `debug`.
 */
export type ProbeLook = {
  sightings: Sighting[] | Record<string, Sighting[]>;
  best: number | Record<string, number>;
  debugPaths: Record<string, string> | null;
};

/** The Game calls a Probe can make, with the wire's fuller look. */
export type Probe = Pick<Game, Exclude<ProbeOp, "look" | "template">> & {
  look: (target: Target | Targets, options?: LookOptions) => Promise<ProbeLook>;
  /** Cuts a region of the Frame into a template PNG and looks for it there. */
  template: (request: TemplateRequest) => Promise<TemplateResult>;
};

/** Calls a Probe op with the Game method's arguments; void answers null. */
export const callProbe = async (
  probe: Probe,
  op: ProbeOp,
  args: unknown[]
): Promise<unknown> => {
  const method = probe[op] as (...a: unknown[]) => Promise<unknown>;
  return (await method(...args)) ?? null;
};
