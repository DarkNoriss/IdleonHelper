import type { UnfinishedMineheadGame } from "@/types/scripts";

/** What is known of an unfinished Minehead game: "6,049 HP and 3 lives left". */
export const leftText = ({
  hp,
  lives,
}: UnfinishedMineheadGame): string | null =>
  hp === null || lives === null
    ? null
    : `${Math.round(hp).toLocaleString("en-US")} HP and ${lives} ${lives === 1 ? "life" : "lives"} left`;

/** The one line the Queue dock shows while a game stands (ADR 0075). */
export const standsText = (game: UnfinishedMineheadGame): string => {
  const left = leftText(game);
  return `An unfinished Minehead game stands${left === null ? "" : `, ${left}`}: it blocks every other script. Finish it on the Minehead page.`;
};
