import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** `changedAt` is of the file the sign-out is of; null when it was not to be
 *  had. No token and no account is in it. */
export type SignOutMark = { changedAt: number | null };

/**
 * A sign-out that could not remove the shared sign-in yet (ADR 0122), kept in
 * this build's own data folder so that it outlives the app. One the disk does
 * not take still counts until the app closes.
 */
export const createSignOutMark = (fileOf: () => string) => {
  let known: SignOutMark | null | undefined;

  const read = async (): Promise<SignOutMark | null> => {
    if (known !== undefined) {
      return known;
    }
    try {
      const { changedAt } = JSON.parse(
        await readFile(fileOf(), "utf8")
      ) as Partial<Record<keyof SignOutMark, unknown>>;
      known = { changedAt: typeof changedAt === "number" ? changedAt : null };
    } catch {
      // Not there, as nearly always, or of no use.
      known = null;
    }
    return known;
  };

  /** Throws when the disk does not take it. */
  const write = async (mark: SignOutMark): Promise<void> => {
    known = mark;
    await mkdir(path.dirname(fileOf()), { recursive: true });
    await writeFile(fileOf(), JSON.stringify(mark));
  };

  const clear = async (): Promise<void> => {
    known = null;
    await rm(fileOf(), { force: true }).catch(() => {});
  };

  return { read, write, clear } as const;
};
