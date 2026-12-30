import { dlopen, FFIType, type Pointer, ptr, toArrayBuffer } from "bun:ffi";

/** Seals bytes so that only the same Windows user can open them. */
export type SecretBox = {
  seal: (plain: Uint8Array) => Uint8Array;
  /** Throws for bytes this user cannot open. */
  open: (sealed: Uint8Array) => Uint8Array;
};

/** Windows never shows a prompt of its own. Without CRYPTPROTECT_LOCAL_MACHINE
 *  (0x4) the seal is for the current user. */
const CRYPTPROTECT_UI_FORBIDDEN = 0x1;

/** DATA_BLOB on 64 bits: a DWORD size, 4 bytes of padding, a pointer. */
const BLOB_BYTES = 16;
const POINTER_AT = 8;

type DpapiCall = (
  dataIn: Pointer,
  description: null,
  entropy: null,
  reserved: null,
  prompt: null,
  flags: number,
  dataOut: Pointer
) => number;

type Libraries = {
  CryptProtectData: DpapiCall;
  CryptUnprotectData: DpapiCall;
  LocalFree: (address: Pointer) => unknown;
};

const loadLibraries = (): Libraries => {
  if (process.platform !== "win32") {
    throw new Error("DPAPI is on Windows only");
  }
  const { ptr: pointer, u32, i32 } = FFIType;
  // (pDataIn, description, pOptionalEntropy, reserved, prompt, flags, pDataOut)
  const crypt = {
    args: [pointer, pointer, pointer, pointer, pointer, u32, pointer],
    returns: i32,
  } as const;
  return {
    ...dlopen("crypt32.dll", {
      CryptProtectData: crypt,
      CryptUnprotectData: crypt,
    }).symbols,
    ...dlopen("kernel32.dll", {
      LocalFree: { args: [pointer], returns: pointer },
    }).symbols,
  };
};

/** What Windows works on now. Windows gets bare addresses, which do not keep the
 *  garbage collector from the bytes behind them. */
const inUse = new Set<unknown>();

const callDpapi = (
  load: () => Libraries,
  name: "CryptProtectData" | "CryptUnprotectData",
  input: Uint8Array
): Uint8Array => {
  if (input.length === 0) {
    throw new Error("DPAPI: nothing to work on");
  }
  const libraries = load();
  const blobIn = new DataView(new ArrayBuffer(BLOB_BYTES));
  const blobOut = new DataView(new ArrayBuffer(BLOB_BYTES));
  const buffers = [input, blobIn, blobOut];
  inUse.add(buffers);
  try {
    blobIn.setUint32(0, input.length, true);
    blobIn.setBigUint64(POINTER_AT, BigInt(ptr(input)), true);
    const isDone = libraries[name](
      ptr(blobIn),
      null,
      null,
      null,
      null,
      CRYPTPROTECT_UI_FORBIDDEN,
      ptr(blobOut)
    );
    if (isDone === 0) {
      throw Object.assign(new Error(`DPAPI: ${name} failed`), {
        code: "DPAPI",
      });
    }
  } finally {
    inUse.delete(buffers);
  }
  const address = Number(blobOut.getBigUint64(POINTER_AT, true)) as Pointer;
  try {
    const theirs = new Uint8Array(
      toArrayBuffer(address, 0, blobOut.getUint32(0, true))
    );
    const ours = theirs.slice();
    theirs.fill(0);
    return ours;
  } finally {
    libraries.LocalFree(address);
  }
};

/** Windows' own store for a user's secrets (DPAPI), called in this process. */
export const createDpapiBox = (load: () => Libraries): SecretBox => {
  let loaded: Libraries | null = null;
  const libraries = () => (loaded ??= load());
  return {
    seal: (plain) => callDpapi(libraries, "CryptProtectData", plain),
    open: (sealed) => callDpapi(libraries, "CryptUnprotectData", sealed),
  };
};

export const dpapiSecretBox = createDpapiBox(loadLibraries);
