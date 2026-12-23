// The 30-day curve beside the status (#421).
import { Block } from "@/components/terminal/block";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import { ForecastChart } from "./forecast-chart";
import { forecastNotes, forecastText, lengthOf } from "./forecast-words";
import type { ForecastState } from "./use-forecast";

const MESSAGES: Record<Exclude<ForecastState["kind"], "ready">, string> = {
  none: "no 30-day forecast: there is no plan to start from",
  working: "the next 30 days are being worked out…",
  unavailable:
    "the 30-day forecast is not available: no worker can work it out, and here it would freeze the page",
  failed: "the next 30 days could not be worked out",
};

const Ready = ({
  forecast,
  savedAt,
}: Extract<ForecastState, { kind: "ready" }>) => {
  const age = useTickingAge(savedAt);
  const days = forecast.days
    .map((day, at) => ({ ...day, at }))
    .filter(({ at }) => at > 0 && (at % 5 === 0 || at === lengthOf(forecast)));
  const last = forecast.days.at(-1)!;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] leading-[1.5] text-foreground">
        {forecastText(forecast)}.
      </p>
      {last.planned > 0 && <ForecastChart forecast={forecast} />}
      <details className="text-[10.5px] leading-[1.5]">
        <summary className="cursor-pointer">
          {`an estimate, worked out once per daily plan${age === null ? "" : `, from the Save written ${fmtAge(Math.max(0, age))}`}: what it counts`}
        </summary>
        <p className="mt-1">{forecastNotes(forecast)}</p>
        {last.leftAlone > 0 && (
          <p className="mt-1">
            In total against the layout as it is:{" "}
            {days
              .map(
                ({ at, planned, leftAlone }) =>
                  `about day ${at} ${Math.round((planned / leftAlone) * 100)}%`
              )
              .join(", ")}
            .
          </p>
        )}
      </details>
    </div>
  );
};

export const ForecastPanel = ({ state }: { state: ForecastState }) => (
  <Block
    className="mb-0 font-mono text-[11px] text-text-dim"
    tag="estimate"
    title="next 30 days"
  >
    {state.kind === "ready" ? <Ready {...state} /> : MESSAGES[state.kind]}
  </Block>
);
