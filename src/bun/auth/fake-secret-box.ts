import type { SecretBox } from "./secret-box";

/** For tests: what one Windows user sealed, another one cannot open. */
export const fakeSecretBox = (user: number): SecretBox => ({
  seal: (plain) => Uint8Array.from([user, ...plain.map((byte) => byte ^ 0xff)]),
  open: (sealed) => {
    if (sealed[0] !== user) {
      throw new Error("sealed for another user");
    }
    return sealed.slice(1).map((byte) => byte ^ 0xff);
  },
});
