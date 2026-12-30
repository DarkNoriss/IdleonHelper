import { randomUUID } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  truncate,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type { SecretBox } from "./secret-box";

export type SignInRead =
  | { state: "kept"; refreshToken: string }
  /** Not there: the player signed out, or never signed in. */
  | { state: "none" }
  /** No place for it, or nothing this Windows user can open. Not a sign-out. */
  | { state: "lost" }
  /** There, but it could not be read now: no word on who is signed in. */
  | { state: "unknown" };

/** The writes of `keep`, a seam for the tests. */
export type SignInDisk = {
  writeFile: (
    to: string,
    data: Uint8Array,
    options: { mode: number }
  ) => Promise<void>;
  rename: (from: string, to: string) => Promise<void>;
};

export type SignInFile = ReturnType<typeof createSignInFile>;

/** Of an error of the disk. Unlike its message, it never holds the path. */
export const codeOf = (error: unknown): unknown =>
  (error as { code?: unknown } | null)?.code;

/** Windows refuses these while another build has the file open for a moment. */
const BUSY_CODES: ReadonlySet<unknown> = new Set(["EBUSY", "EPERM", "EACCES"]);
const BUSY_TRIES = 10;
const BUSY_WAIT_MS = 20;

/** A write takes moments: a temporary file this old is of a build that died. */
const LEFT_BEHIND_MS = 60_000;

const whenNotBusy = async <T>(act: () => Promise<T>): Promise<T> => {
  for (let tried = 1; ; tried++) {
    try {
      return await act();
    } catch (error) {
      if (tried === BUSY_TRIES || !BUSY_CODES.has(codeOf(error))) {
        throw error;
      }
      await Bun.sleep(BUSY_WAIT_MS);
    }
  }
};

const ignoreMissing = (error: unknown): void => {
  if (codeOf(error) !== "ENOENT") {
    throw error;
  }
};

/**
 * Google's refresh token in one file that every build of the app reads (ADR
 * 0122), sealed for the Windows user. No error of it names the token, but one of
 * the disk names the path. `fileOf` gives null when there is no place for it.
 */
export const createSignInFile = ({
  fileOf,
  box,
  disk = { writeFile, rename },
}: {
  fileOf: () => string | null;
  box: SecretBox;
  disk?: SignInDisk;
}) => {
  const read = async (): Promise<SignInRead> => {
    const file = fileOf();
    if (file === null) {
      return { state: "lost" };
    }
    let sealed: Uint8Array;
    try {
      sealed = await whenNotBusy(() => readFile(file));
    } catch (error) {
      if (codeOf(error) !== "ENOENT") {
        return { state: "unknown" };
      }
      // A sign-out leaves the folder.
      const hasFolder = await stat(path.dirname(file)).then(
        () => true,
        () => false
      );
      return { state: hasFolder ? "none" : "lost" };
    }
    try {
      const { refreshToken } = JSON.parse(
        new TextDecoder().decode(box.open(sealed))
      ) as { refreshToken?: unknown };
      return typeof refreshToken === "string" && refreshToken !== ""
        ? { state: "kept", refreshToken }
        : { state: "lost" };
    } catch {
      return { state: "lost" };
    }
  };

  /** Throws, and leaves the file as it was, when `signal` aborts before the new
   *  one is in place. */
  const keep = async (
    refreshToken: string,
    signal?: AbortSignal
  ): Promise<void> => {
    const file = fileOf();
    if (file === null) {
      throw Object.assign(new Error("no home folder"), { code: "NO_HOME" });
    }
    const sealed = box.seal(
      new TextEncoder().encode(JSON.stringify({ refreshToken }))
    );
    await mkdir(path.dirname(file), { recursive: true });
    // A name of its own, so that two builds never write the same one, and
    // renamed into place, so that no build reads half a file.
    const written = `${file}.${randomUUID()}.tmp`;
    try {
      await disk.writeFile(written, sealed, { mode: 0o600 });
      await whenNotBusy(async () => {
        signal?.throwIfAborted();
        await disk.rename(written, file);
      });
    } catch (error) {
      await rm(written, { force: true }).catch(() => {});
      throw error;
    }
  };

  /** Takes away what a build that died left: it holds a sealed token too. */
  const removeLeftBehind = async (): Promise<void> => {
    const file = fileOf();
    if (file === null) {
      return;
    }
    const dir = path.dirname(file);
    try {
      for (const name of await readdir(dir)) {
        if (!name.startsWith(`${path.basename(file)}.`)) {
          continue;
        }
        const left = path.join(dir, name);
        if (Date.now() - (await stat(left)).mtimeMs > LEFT_BEHIND_MS) {
          await rm(left, { force: true });
        }
      }
    } catch {
      // No folder, or another build is at it: the next start tries again.
    }
  };

  /** Signs out every build: a file that is gone means that and nothing else. */
  const remove = async (): Promise<void> => {
    const file = fileOf();
    if (file === null) {
      return;
    }
    await whenNotBusy(() => unlink(file)).catch(ignoreMissing);
    await removeLeftBehind();
  };

  /** Takes the token out of the file, and signs nobody out: it then reads as
   *  lost. With a token given, only when the file holds that one. */
  const blank = async (onlyToken?: string): Promise<void> => {
    const file = fileOf();
    if (file === null) {
      return;
    }
    if (onlyToken !== undefined) {
      const now = await read();
      if (now.state !== "kept" || now.refreshToken !== onlyToken) {
        return;
      }
    }
    await whenNotBusy(() => truncate(file)).catch(ignoreMissing);
  };

  return { read, keep, remove, blank, removeLeftBehind } as const;
};
