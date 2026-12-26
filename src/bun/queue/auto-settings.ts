// What the player set for each Auto, as the window tells it at its start and at
// each change (#674, #675).

export const createAutoSettings = (
  /** The args the Auto last had in the Queue, maybe of an earlier app start. */
  keptArgsOf: (scriptId: string) => readonly unknown[] | null
) => {
  const told = new Map<string, Record<string, unknown>>();

  /** What an Auto is started with: only what its page has now. The kept args can
   *  be older, and spend what the player has switched off since (ADR 0094). */
  const argsToStart = (scriptId: string): readonly unknown[] | null => {
    const settings = told.get(scriptId);
    return settings === undefined ? null : ["auto", settings];
  };

  return {
    came: (scriptId: string, settings: Record<string, unknown>): void => {
      told.set(scriptId, settings);
    },
    argsToStart,
    /** For what is only shown of an Auto that is off. */
    argsToShow: (scriptId: string): readonly unknown[] | null =>
      argsToStart(scriptId) ?? keptArgsOf(scriptId),
  } as const;
};
