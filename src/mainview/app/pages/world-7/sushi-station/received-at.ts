// When the page first held a Save (#264), apart from the RPC-bound session
// hooks so pure modules and tests can use it.

const seenAt = new WeakMap<object, number>();

/**
 * When the view first held this Save's station (#264): a new Save is a new
 * object, so this is when that Save reached the page. What the last Auto
 * Cycle saw on screen wins over a Save received up to a cloud-write
 * interval after it (`seenByRun`).
 */
export const receivedAtOf = (station: object): number => {
  let at = seenAt.get(station);
  if (at === undefined) {
    at = Date.now();
    seenAt.set(station, at);
  }
  return at;
};
