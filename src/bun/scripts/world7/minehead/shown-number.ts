/** A number on the Minehead screen. The true one is less than `step` away. */
export type ShownNumber = { value: number; step: number };

/** Between what the true number is: a shortened one is rounded up, a whole one
 *  down. */
export const rangeOf = ({ value, step }: ShownNumber): [number, number] =>
  step === 1 ? [value, value + 1] : [value - step, value];

const FULL = /^\d{1,3}(?:,\d{3})*$/;
const SHORT = /^(\d{1,3})(?:\.(\d{1,2}))?(K|M|B|T|QQ|Q|e(\d{2,3}))$/;
const UNITS: Record<string, number> = {
  K: 1e3,
  M: 1e6,
  B: 1e9,
  T: 1e12,
  Q: 1e15,
  QQ: 1e18,
};

/** The game rounds a shortened number up to three digits and drops the zeros at
 *  its end, so "7Q" can be 6.99Q and more (game code). null when it is not
 *  whole. */
export const shownNumber = (text: string): ShownNumber | null => {
  if (FULL.test(text)) {
    return { value: Number(text.replaceAll(",", "")), step: 1 };
  }
  const short = SHORT.exec(text);
  if (short === null) {
    return null;
  }
  const [, whole = "", decimals = "", letter = "", exponent] = short;
  const unit = exponent === undefined ? UNITS[letter]! : 10 ** Number(exponent);
  return {
    value: Number(`${whole}.${decimals || "0"}`) * unit,
    step: unit * 10 ** (whole.length - 3),
  };
};
