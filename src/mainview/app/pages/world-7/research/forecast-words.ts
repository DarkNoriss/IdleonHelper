// The Research page's words for the 30-day forecast (#421).
import type { ResearchForecast } from "@/shared/research/forecast";
import { LEAST_GAIN } from "@/shared/research/lens-plan";
import { bonusName, count, percentText } from "./words";

/** The days that a forecast looks ahead. */
export const lengthOf = ({ days }: ResearchForecast): number => days.length - 1;

/** What the plans come to, and about when. Every day's plan moves the days,
 *  so each says "about". */
export const forecastText = (forecast: ResearchForecast): string => {
  const { days, gain, rateBack, totalAhead } = forecast;
  const length = lengthOf(forecast);
  if (gain === null) {
    return days.at(-1)!.planned > 0
      ? "The layout as it is earns nothing by itself; with a plan every day it does"
      : `Nothing earns Research EXP in the next ${length} days`;
  }
  const total = `about ${percentText(gain, 0)} EXP in total after ${length} days (estimate)`;
  if (Math.abs(gain) < LEAST_GAIN && rateBack === 0) {
    return `A plan every day earns about the same as the layout as it is over ${length} days (estimate)`;
  }
  if (rateBack === 0) {
    return `With a plan every day: ${total}, and never behind`;
  }
  const back =
    rateBack === null
      ? `EXP per hour is not back within ${length} days`
      : `EXP per hour is back about day ${rateBack}`;
  const ahead =
    totalAhead === null
      ? `the total is not ahead within ${length} days`
      : `the total is ahead about day ${totalAhead}`;
  return `With a plan every day EXP per hour is lower at first, on purpose. ${back}, ${ahead}: ${total}`;
};

/** What the forecast leaves out or takes as given. */
export const forecastNotes = ({
  missing,
  proven,
  additiveMeasured,
}: ResearchForecast): string => {
  const notes = [
    "Modelled, not seen in the game: a day is 24 hours with the game open, the Lenses are planned again every day, the Grid shapes lie as planned today, and no Observation is found and no Grid square bought on the way",
    additiveMeasured
      ? ""
      : "The Additive part of the Research multiplier is not measured yet",
    missing.length > 0
      ? `${count(missing.length, "bonus counts", "bonuses count")} as 0: ${missing.map(bonusName).join(", ")}`
      : "",
    proven
      ? ""
      : "Not proven best: the search for a day's plan stopped at its limit",
  ];
  return `${notes.filter((note) => note !== "").join(". ")}.`;
};
