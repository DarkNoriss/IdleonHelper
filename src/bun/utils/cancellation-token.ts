/** What a cancelled token throws; recognise it with `instanceof`, not its message. */
export class OperationCancelledError extends Error {
  constructor() {
    super("Operation was cancelled");
    this.name = "OperationCancelledError";
  }
}

export type CancellationToken = {
  isCancelled: () => boolean;
  cancel: () => void;
  throwIfCancelled: () => void;
  /**
   * Calls `listener` once when the token is cancelled (at once if it already
   * is); returns the function that removes it.
   */
  onCancel: (listener: () => void) => () => void;
};

export const createCancellationToken = (): CancellationToken => {
  let cancelled = false;
  const listeners = new Set<() => void>();
  return {
    isCancelled: () => cancelled,
    cancel: () => {
      if (cancelled) {
        return;
      }
      cancelled = true;
      for (const listener of listeners) {
        listener();
      }
      listeners.clear();
    },
    onCancel: (listener) => {
      if (cancelled) {
        listener();
        return () => {};
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    throwIfCancelled: () => {
      if (cancelled) {
        throw new OperationCancelledError();
      }
    },
  };
};

export const delay = async (
  milliseconds: number,
  token: CancellationToken
): Promise<void> => {
  return new Promise<void>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      if (checkIntervalId) {
        clearInterval(checkIntervalId);
      }
      if (token.isCancelled()) {
        reject(new OperationCancelledError());
      } else {
        resolve();
      }
    }, milliseconds);

    const checkIntervalId = setInterval(() => {
      if (token.isCancelled()) {
        clearTimeout(timeoutId);
        clearInterval(checkIntervalId);
        reject(new OperationCancelledError());
      }
    }, 100);
  });
};
