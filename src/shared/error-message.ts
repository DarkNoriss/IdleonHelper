/** The message of a caught value: an Error's message, else the fallback or the value as a string. */
export const errorMessage = (error: unknown, fallback?: string): string => {
  if (error instanceof Error) {
    return error.message;
  }
  return fallback ?? String(error);
};
