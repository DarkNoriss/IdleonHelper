import { describe, expect, test } from "bun:test";
import { createSavePush, type SavePushed } from "./save-push";

const envelope = (lastUpdated: number, sushi = "[[1]]") =>
  JSON.stringify({ data: { Sushi: sushi }, lastUpdated });

const pusher = () => {
  const sent: SavePushed[] = [];
  return { push: createSavePush((save) => sent.push(save)), sent };
};

describe("save push", () => {
  test("sends the first Save as the store's JSON string", () => {
    const { push, sent } = pusher();

    push(envelope(1), false);

    expect(sent).toEqual([{ json: envelope(1), fromCache: false }]);
  });

  test("does not send the same Save again (a metadata-only snapshot)", () => {
    const { push, sent } = pusher();

    push(envelope(1), false);
    push(envelope(1), false);

    expect(sent).toHaveLength(1);
  });

  test("sends when the content or lastUpdated changed", () => {
    const { push, sent } = pusher();

    push(envelope(1), false);
    push(envelope(2), false);
    push(envelope(2, "[[2]]"), false);

    expect(sent.map((s) => s.json)).toEqual([
      envelope(1),
      envelope(2),
      envelope(2, "[[2]]"),
    ]);
  });

  test("sends again when the same Save goes from cache to the server", () => {
    const { push, sent } = pusher();

    push(envelope(1), true);
    push(envelope(1), false);

    expect(sent.map((s) => s.fromCache)).toEqual([true, false]);
  });

  test("an empty store sends null once, and nothing before any Save", () => {
    const { push, sent } = pusher();

    push("", false);
    push(envelope(1), false);
    push("", false);
    push("", false);

    expect(sent.map((s) => s.json)).toEqual([envelope(1), null]);
  });
});
