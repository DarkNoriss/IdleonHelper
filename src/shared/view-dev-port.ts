/** The env var that names the port of the view's Vite dev server (#719). */
export const VIEW_PORT_ENV = "IDLEON_HELPER_VIEW_PORT";

/** The port when the env var is not set: the one the app that runs the Autos keeps. */
export const DEFAULT_VIEW_PORT = 5173;

/**
 * The port of the view's Vite dev server for this run: `vite.config.ts`
 * serves on it and a dev build's main process looks for the view there, so
 * two checkouts never share a server. Throws on a value that is no port: a
 * typo must not fall back to the port another app holds.
 */
export const viewDevPort = (
  env: Record<string, string | undefined>
): number => {
  const raw = env[VIEW_PORT_ENV]?.trim();
  if (raw === undefined || raw === "") {
    return DEFAULT_VIEW_PORT;
  }
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1024 || port > 65_535) {
    throw new Error(
      `${VIEW_PORT_ENV} is "${raw}": it must be a port from 1024 to 65535`
    );
  }
  return port;
};

/** The address of the view's Vite dev server on that port. */
export const viewDevUrl = (port: number): string => `http://localhost:${port}`;
