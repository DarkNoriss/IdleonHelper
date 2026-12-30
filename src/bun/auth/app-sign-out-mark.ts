import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { createSignOutMark } from "./sign-out-mark";

export const appSignOutMark = createSignOutMark(() =>
  join(Utils.paths.userData, "sign-out-pending.json")
);
