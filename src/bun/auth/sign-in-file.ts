import { randomUUID } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type { SecretBox } from "./secret-box";

export type SignInRead =
  | { state: "kept"; refreshToken: string }
  /** Not there, or nothing this Windows user can open. */
  | { state: "none" }
  /** There, but it could not be read now: no word on who is signed in. */
  | { state: "unknown" };

export type SignInFile = ReturnType<typeof createSignInFile>;

const codeOf = (error: unknown): unknown =>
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

/**
 * Google's refresh token in one file that every build of the app reads (ADR
 * 0122), sealed for the Windows user. No error of it names the token.
 */
export const createSignInFile = ({
  file,
  box,
}: {
  file: string;
  box: SecretBox;
}) => {
  const read = async (): Promise<SignInRead> => {
    let sealed: Uint8Array;
    try {
      sealed = await whenNotBusy(() => readFile(file));
    } catch (error) {
      return { state: codeOf(error) === "ENOENT" ? "none" : "unknown" };
    }
    try {
      const { refreshToken } = JSON.parse(
        new TextDecoder().decode(box.open(sealed))
      ) as { refreshToken?: unknown };
      return typeof refreshToken === "string" && refreshToken !== ""
        ? { state: "kept", refreshToken }
        : { state: "none" };
    } catch {
      return { state: "none" };
    }
  };

  const keep = async (refreshToken: string): Promise<void> => {
    const sealed = box.seal(
      new TextEncoder().encode(JSON.stringify({ refreshToken }))
    );
    await mkdir(path.dirname(file), { recursive: true });
    // A name of its own, so that two builds never write the same one, and
    // renamed into place, so that no build reads half a file.
    const written = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(written, sealed, { mode: 0o600 });
      await whenNotBusy(() => rename(written, file));
    } catch (error) {
      await rm(written, { force: true }).catch(() => {});
      throw error;
    }
  };

  /** They hold a sealed token too. */
  const removeLeftBehind = async (): Promise<void> => {
    const dir = path.dirname(file);
    for (const name of await readdir(dir)) {
      if (!name.startsWith(`${path.basename(file)}.`)) {
        continue;
      }
      const left = path.join(dir, name);
      if (Date.now() - (await stat(left)).mtimeMs > LEFT_BEHIND_MS) {
        await rm(left, { force: true });
      }
    }
  };

  const remove = async (): Promise<void> => {
    try {
      await whenNotBusy(() => unlink(file));
    } catch (error) {
      if (codeOf(error) !== "ENOENT") {
        throw error;
      }
    }
    await removeLeftBehind().catch(() => {
      // No folder, or another build is at it: the next sign-out tries again.
    });
  };

  /** Leaves the file when another build has put a newer token in it. */
  const removeIfHolds = async (refreshToken: string): Promise<void> => {
    const now = await read();
    if (now.state === "kept" && now.refreshToken === refreshToken) {
      await remove();
    }
  };

  return { read, keep, remove, removeIfHolds } as const;
};
