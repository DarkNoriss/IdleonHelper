import { describe, expect, it } from "bun:test";
import { dpapiSecretBox } from "./secret-box";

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
