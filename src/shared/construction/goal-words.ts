// The weights of the Cog board goal in words, for the page and the gain tool.
import type { GoalWeights } from "./goal";

export const weightsText = ({
  flaggyRate,
  constructionExp,
  buildRate,
}: GoalWeights): string =>
  `Flaggy rate ${flaggyRate}, EXP ${constructionExp}, build rate ${buildRate}`;
