// What the page offers for a character that the Sushi Station takes off its map
// (#753, ADR 0117): while Auto is in the Queue, to stop it at home; else, to
// bring home one that was left.
import type { QueueItem, SushiLeft } from "@/types/scripts";
import { isAutoItem, isMode, SUSHI_SCRIPT_ID } from "./auto-item";

export type WayHomeOffer =
  | {
      kind: "stop";
      itemId: string;
      /** Its last Run is asked for already. */
      isStopping: boolean;
    }
  /** `left` is null while the way home of a record just followed ends. */
  | { kind: "home"; left: SushiLeft | null };

export const wayHomeOffer = (
  queue: readonly QueueItem[],
  left: SushiLeft | null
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
  return left !== null || items.some((i) => isMode("home")(i.args))
    ? { kind: "home", left }
    : null;
};

export const leftLine = ({ on, home, auto }: SushiLeft): string =>
  `the character was left on ${on.join(" or ")}: its own map is ${home}, and AUTO was ${auto}`;
