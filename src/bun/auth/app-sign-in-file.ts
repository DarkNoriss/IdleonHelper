import { homedir } from "node:os";
import path from "node:path";
import { logger } from "../utils/logger";
import { dpapiSecretBox, type SecretBox } from "./secret-box";
import { createSignInFile } from "./sign-in-file";

/** Null when there is no full path to a home folder, as with an empty or a
 *  relative USERPROFILE. */
const fileInHome = (home: () => string): string | null => {
  try {
    const file = path.join(home(), ".idleon-helper", "sign-in.dat");
    return path.resolve(file) === file ? file : null;
  } catch {
    // Bun throws when it finds no home folder.
    return null;
  }
};

/**
 * In the user's profile folder, not in the app's data folder: that one is per
 * build, and all of AppData is redirected for an app started from inside a
 * packaged one (ADR 0122). The folder is looked for on first use, so that a PC
 * without one still starts the app.
 */
export const createAppSignInFile = ({
  home,
  box,
  warn,
}: {
  home: () => string;
  box: SecretBox;
  warn: (message: string) => void;
}) => {
  let found: { file: string | null } | null = null;
  const fileOf = (): string | null => {
    if (!found) {
      found = { file: fileInHome(home) };
      if (found.file === null) {
        warn("no usable home folder: the sign-in is not shared between builds");
      }
    }
    return found.file;
  };
  return createSignInFile({ fileOf, box });
};

export const appSignInFile = createAppSignInFile({
  home: homedir,
  box: dpapiSecretBox,
  warn: (message) => logger.warn(message),
});
