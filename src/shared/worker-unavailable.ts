/**
 * No worker can answer, and the caller said that nothing runs in its place
 * (ADR 0014): work too long for the calling thread. The caller says that the
 * answer is not available.
 */
export class WorkerUnavailableError extends Error {
  constructor(why: string) {
    super(`no worker to answer: ${why}`);
    this.name = "WorkerUnavailableError";
  }
}
