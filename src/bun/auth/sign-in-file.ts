import { randomUUID } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  truncate,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type { SecretBox } from "./secret-box";

export type SignInRead =
  | { state: "kept"; refreshToken: string }
  /** Not in its folder: the player signed out. */
  | { state: "none" }
  /** No folder of it either: no build kept one here. Not a sign-out. */
  | { state: "never" }
  /** No place for it, or nothing this Windows user can open. Not a sign-out. */
  | { state: "lost" }
  /** There, but it could not be read now: no word on who is signed in. */
  | { state: "unknown" };

/** A seam for the tests. */
export type SignInDisk = {
  readFile: (file: string) => Promise<Uint8Array>;
  writeFile: (
    to: string,
    data: Uint8Array,
    options: { mode: number }
  ) => Promise<void>;
  rename: (from: string, to: string) => Promise<void>;
  unlink: (file: string) => Promise<void>;
};

export type SignInFile = ReturnType<typeof createSignInFile>;

/** Of an error of the disk. Unlike its message, it never holds the path. */
export const codeOf = (error: unknown): unknown =>
  (error as { code?: unknown } | null)?.code;

/** Windows refuses these while another build has the file open for a moment. */
const BUSY_CODES: ReadonlySet<unknown> = new Set(["EBUSY", "EPERM", "EACCES"]);
const BUSY_TRIES = 25;
const BUSY_WAIT_MS = 20;

/** A write takes moments: a temporary file this old is of a build that died. */
const LEFT_BEHIND_MS = 60_000;

/** Seen on Windows, rarely: no file for a moment while another one is renamed
 *  into its place. */
const GONE_TRIES = 3;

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
  disk = { readFile, writeFile, rename, unlink },
}: {
  fileOf: () => string | null;
  box: SecretBox;
  disk?: SignInDisk;
}) => {
  const readSealed = async (file: string): Promise<Uint8Array> => {
    for (let tried = 1; ; tried++) {
      try {
        return await whenNotBusy(() => disk.readFile(file));
      } catch (error) {
        if (tried === GONE_TRIES || codeOf(error) !== "ENOENT") {
          throw error;
        }
        await Bun.sleep(BUSY_WAIT_MS);
      }
    }
  };

  const read = async (): Promise<SignInRead> => {
    const file = fileOf();
    if (file === null) {
      return { state: "lost" };
    }
    let sealed: Uint8Array;
    try {
      sealed = await readSealed(file);
    } catch (error) {
      if (codeOf(error) !== "ENOENT") {
        return { state: "unknown" };
      }
      // A sign-out leaves the folder.
      const hasFolder = await stat(path.dirname(file)).then(
        () => true,
        () => false
      );
      return { state: hasFolder ? "none" : "never" };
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
   *  one is in place. Gives what takes this write back. */
  const keep = async (
    refreshToken: string,
    signal?: AbortSignal
  ): Promise<() => Promise<void>> => {
    const file = fileOf();
    if (file === null) {
      throw Object.assign(new Error("no home folder"), { code: "NO_HOME" });
    }
    const sealed = box.seal(
      new TextEncoder().encode(JSON.stringify({ refreshToken }))
    );
    const dir = path.dirname(file);
    const madeFolder = (await mkdir(dir, { recursive: true })) !== undefined;
    let hadFile = true;
    // A name of its own, so that two builds never write the same one, and
    // renamed into place, so that no build reads half a file.
    const written = `${file}.${randomUUID()}.tmp`;
    try {
      await disk.writeFile(written, sealed, { mode: 0o600 });
      // Not in the tries below: a look at the file can hold up another build.
      hadFile = await stat(file).then(
        () => true,
        (error) => codeOf(error) !== "ENOENT"
      );
      await whenNotBusy(async () => {
        signal?.throwIfAborted();
        await disk.rename(written, file);
      });
    } catch (error) {
      await rm(written, { force: true }).catch(() => {});
      throw error;
    }
    return async () => {
      const now = await read();
      if (now.state !== "kept" || now.refreshToken !== refreshToken) {
        return;
      }
      if (hadFile) {
        // The older one is lost. A file that is gone would be a sign-out.
        await blank();
        return;
      }
      // An empty file would hide the sign-out from before this write.
      await whenNotBusy(() => disk.unlink(file)).catch(ignoreMissing);
      if (madeFolder) {
        await rmdir(dir).catch(() => {});
      }
    };
  };

  /** Of the file that is there now: another one has another. */
  const changedAt = async (): Promise<number | null> => {
    const file = fileOf();
    return file === null
      ? null
      : await stat(file).then(
          ({ mtimeMs }) => mtimeMs,
          () => null
        );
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

  /** Signs out every build: a file that is gone from its folder means that and
   *  nothing else. With the time of a file given, false when another build has
   *  put a newer one there: that one stays. */
  const remove = async (
    ofChangedAt: number | null = null
  ): Promise<boolean> => {
    const file = fileOf();
    if (file === null) {
      return true;
    }
    const isRemoved = await whenNotBusy(async () => {
      // At each try: another build can sign in between two of them.
      const now = ofChangedAt === null ? null : await changedAt();
      if (now !== null && now !== ofChangedAt) {
        return false;
      }
      await disk.unlink(file).catch(ignoreMissing);
      return true;
    });
    await mkdir(path.dirname(file), { recursive: true });
    await removeLeftBehind();
    return isRemoved;
  };

  /** Takes the token out of the file, and signs nobody out: it then reads as
   *  lost. */
  const blank = async (): Promise<void> => {
    const file = fileOf();
    if (file === null) {
      return;
    }
    await whenNotBusy(() => truncate(file)).catch(ignoreMissing);
  };

  return {
    read,
    keep,
    changedAt,
    remove,
    blank,
    removeLeftBehind,
  } as const;
};
