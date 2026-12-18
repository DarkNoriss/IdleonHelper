// Which links the window may hand to the OS. Utils.openExternal is a bare
// ShellExecuteW, so anything but http and https (file:, javascript:, custom
// protocol handlers, UNC paths) must never reach it.

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

/** The `detail` of Electrobun's `new-window-open` event. */
export type NewWindowDetail =
  | string
  | {
      url: string;
      isCmdClick?: boolean;
      modifierFlags?: number;
      targetDisposition?: number;
      userGesture?: boolean;
    };

/** The URL to open in the default browser, or null if it must not open. */
export const externalUrlToOpen = (detail: NewWindowDetail): string | null => {
  const raw = typeof detail === "string" ? detail : detail.url;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  return ALLOWED_PROTOCOLS.has(url.protocol) ? raw : null;
};
