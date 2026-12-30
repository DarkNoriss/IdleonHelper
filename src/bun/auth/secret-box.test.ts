import { describe, expect, it } from "bun:test";
import { createDpapiBox, dpapiSecretBox } from "./secret-box";

describe("the call to DPAPI", () => {
  it("is for this user only, and never shows a prompt", () => {
    const flags: number[] = [];
    const refuse = (...args: unknown[]) => {
      flags.push(args[5] as number);
      return 0;
    };
    const box = createDpapiBox(() => ({
      CryptProtectData: refuse,
      CryptUnprotectData: refuse,
      LocalFree: () => null,
    }));
    expect(() => box.seal(new Uint8Array([1]))).toThrow("CryptProtectData");
    expect(() => box.open(new Uint8Array([1]))).toThrow("CryptUnprotectData");
    // CRYPTPROTECT_UI_FORBIDDEN, and not CRYPTPROTECT_LOCAL_MACHINE (0x4).
    expect(flags).toEqual([0x1, 0x1]);
  });
});

// The real Windows call, on made-up bytes. All other tests use a fake box.
describe.skipIf(process.platform !== "win32")("the DPAPI box", () => {
  it("opens what it sealed, which does not show the plain bytes", () => {
    const plain = Buffer.from("made-up bytes");
    const sealed = dpapiSecretBox.seal(plain);
    expect(Buffer.from(sealed).includes(plain)).toBe(false);
    expect(Buffer.from(dpapiSecretBox.open(sealed))).toEqual(plain);
  });

  it("refuses a damaged seal", () => {
    const sealed = dpapiSecretBox.seal(Buffer.from("made-up bytes"));
    sealed[sealed.length - 1]! ^= 0xff;
    expect(() => dpapiSecretBox.open(sealed)).toThrow("DPAPI");
    expect(() => dpapiSecretBox.open(new Uint8Array())).toThrow("DPAPI");
  });
});
