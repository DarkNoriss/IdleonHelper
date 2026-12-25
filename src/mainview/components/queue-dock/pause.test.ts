// The dock's pause and resume (#722): one button that says what a press does,
// and a line that says why nothing starts.

import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PauseButton, pausedLine } from "./pause";

const button = (isPaused: boolean) => {
  const pressed: string[] = [];
  const element = PauseButton({
    isPaused,
    onPause: () => pressed.push("pause"),
    onResume: () => pressed.push("resume"),
  });
  element.props.onClick();
  return { html: renderToStaticMarkup(element), pressed };
};

describe("pause and resume at the dock", () => {
  test("the button pauses a Queue that is not paused", () => {
    const { html, pressed } = button(false);
    expect(html).toContain("pause");
    expect(html).not.toContain("▶ resume");
    expect(pressed).toEqual(["pause"]);
  });

  test("and resumes one that is", () => {
    const { html, pressed } = button(true);
    expect(html).toContain("resume");
    expect(html).not.toContain("pause");
    expect(pressed).toEqual(["resume"]);
  });

  test("the line says that nothing starts, or which script still stops", () => {
    expect(pausedLine(null)).toBe(
      "queue paused · nothing in it starts until you press resume"
    );
    expect(pausedLine("Research")).toBe("queue paused · Research is stopping");
  });
});
