import type { Cauldron } from "@/types/alchemy";
import { type Bubble, BUBBLES } from "./bubbles";

export const CAULDRON_NAMES: Record<Cauldron, string> = {
  power: "Power",
  quicc: "Quicc",
  highIq: "High-IQ",
  kazam: "Kazam",
};

const names = BUBBLES.map(({ name }) => name);
const shared = new Set(names.filter((name, i) => names.indexOf(name) !== i));

/** A Bubble's name for the player, with its cauldron when another one has the
 *  same name: the game has an "Essence Boost" in each. */
export const bubbleLabel = ({ name, cauldron }: Bubble): string =>
  shared.has(name) ? `${name} (${CAULDRON_NAMES[cauldron]})` : name;
