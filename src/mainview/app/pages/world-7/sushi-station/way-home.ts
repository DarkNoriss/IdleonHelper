// What the page offers for a character that the Sushi Station takes off its map
// (#753, ADR 0117): while Auto is in the Queue, to stop it at home; with nothing
// of the Script there, to bring home one that was left.
import type { QueueItem, SushiLeft } from "@/types/scripts";
import { isAutoItem, isMode, SUSHI_SCRIPT_ID } from "./auto-item";

export type WayHomeOffer =
  | {
      kind: "stop";
      itemId: string;
      /** Its last Run is asked for already. */
      isStopping: boolean;
    }
  /** `left` is null while the way home of a record just followed ends, and
   *  while another Run has a record of its own. */
  | { kind: "home"; left: SushiLeft | null };

export const wayHomeOffer = (
  queue: readonly QueueItem[],
  left: SushiLeft | null,
  now: number
): WayHomeOffer | null => {
  const items = queue.filter((i) => i.scriptId === SUSHI_SCRIPT_ID);
  const auto = items.find((i) => isAutoItem(i.args));
  if (auto !== undefined) {
    return {
      kind: "stop",
      itemId: auto.itemId,
      isStopping: isMode("last")(auto.args),
    };
  }
  const homes = items.filter((i) => isMode("home")(i.args));
  // A one-use mode writes the record too: its own Run brings the character home.
  const isLeft =
    left !== null && now < left.until && homes.length === items.length;
  return isLeft || homes.length > 0
    ? { kind: "home", left: isLeft ? left : null }
    : null;
};

export const leftLine = ({ on, home, auto }: SushiLeft): string =>
  `the character was left on ${on.join(" or ")}: its own map is ${home}, and AUTO was ${auto}`;
