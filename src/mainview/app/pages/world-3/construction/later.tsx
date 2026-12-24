// What comes by itself, soonest first.
import type { LaterEvent, NextRun } from "@/shared/construction/due";
import { placeText } from "@/shared/construction/place-words";
import { whenText } from "../../world-7/research/auto-words";
import { returnText } from "./auto-words";
import { buildingName } from "./jobs-words";
import { span } from "./words";

const HOUR_MS = 60 * 60_000;

const inText = (event: LaterEvent, now: number): string => {
  const hours = (event.at - now) / HOUR_MS;
  if (hours <= 0) {
    return "may have passed since this Save";
  }
  const atMost = event.kind !== "reset" && event.atMost;
  return `in ${atMost ? "at most" : "about"} ${span(hours)}`;
};

const eventText = (event: LaterEvent): string => {
  switch (event.kind) {
    case "reset":
      return "the daily reset";
    case "building":
      return `${buildingName(event.building)} is full, by today's build rate`;
    case "cogSlot":
      return `the next Cog slot opens (${placeText(event.place)}), ${event.planned ? "with the plan for the Cog board" : "by today's Flaggy rate"}`;
  }
};

export const Later = ({
  events,
  isPlanning,
  next = null,
  now,
}: {
  events: readonly LaterEvent[];
  /** When Construction Auto comes back. */
  next?: NextRun | null;
  isPlanning: boolean;
  now: number;
}) => (
  <section
    className="rounded-[5px] border border-border bg-panel px-3 py-2 font-mono text-[10.5px] leading-[1.5] text-text-dim"
    data-later-list=""
  >
    <h2 className="text-[12px] text-foreground">Later</h2>
    <ul>
      {next !== null && (
        <li data-later="auto">
          <span className="text-foreground">{whenText(next.at)}:</span>{" "}
          Construction Auto comes back, {returnText(next)}
        </li>
      )}
      {events.map((event) => (
        <li data-later={event.kind} key={event.kind}>
          <span className="text-foreground">{inText(event, now)}:</span>{" "}
          {eventText(event)}
        </li>
      ))}
    </ul>
    {isPlanning ? (
      <p>The next Cog slot waits for the plan: planning…</p>
    ) : (
      events.length === 0 &&
      next === null && <p>Nothing that the Save gives a time for.</p>
    )}
  </section>
);
