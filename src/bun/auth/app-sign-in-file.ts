import { homedir } from "node:os";
import path from "node:path";
import { dpapiSecretBox } from "./secret-box";
import { createSignInFile } from "./sign-in-file";

/**
 * In the user's profile folder, not in the app's data folder: that one is per
 * build, and all of AppData is redirected for an app started from inside a
 * packaged one (ADR 0122).
 */
export const appSignInFile = createSignInFile({
  file: path.join(homedir(), ".idleon-helper", "sign-in.dat"),
  box: dpapiSecretBox,
});
