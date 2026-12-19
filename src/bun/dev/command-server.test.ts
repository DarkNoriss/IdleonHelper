import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  type CommandActions,
  type CommandServer,
  startCommandServer,
} from "./command-server";

const noActions: CommandActions = {
  scripts: () => [],
  run: () => ({ itemId: "", transcriptPath: "" }),
  cancel: () => false,
  panic: () => ({ cancelledItemIds: [] }),
  status: () => ({}),
  transcriptPath: () => "",
  save: () => null,
  probe: async () => ({ runId: "", result: null }),
};

const authed = (s: CommandServer, method = "GET", body?: unknown) => ({
  method,
  headers: { Authorization: `Bearer ${s.token}` },
  body: body === undefined ? undefined : JSON.stringify(body),
});

describe("startCommandServer", () => {
  let root: string;
  let dataDir: string;
  let server: CommandServer | null;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "idleon-cmd-"));
    // userData may not exist yet on a fresh install.
    dataDir = path.join(root, "userData");
    server = null;
  });

  afterEach(() => {
    server?.stop();
    rmSync(root, { recursive: true, force: true });
  });

  const start = (actions: Partial<CommandActions> = {}): CommandServer => {
    server = startCommandServer({
      dataDir,
      version: "1.2.3",
      actions: { ...noActions, ...actions },
    });
    return server;
  };

  it("writes the token and port files and answers /health without a token", async () => {
    const s = start();

    expect(readFileSync(path.join(dataDir, "dev-port"), "utf8")).toBe(
      String(s.port)
    );
    expect(readFileSync(path.join(dataDir, "dev-token"), "utf8")).toBe(s.token);

    const res = await fetch(`http://127.0.0.1:${s.port}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      port: s.port,
      appVersion: "1.2.3",
    });
  });

  it("deletes the token and port files and stops listening on stop", async () => {
    const s = start();
    s.stop();
    server = null;

    expect(existsSync(path.join(dataDir, "dev-token"))).toBe(false);
    expect(existsSync(path.join(dataDir, "dev-port"))).toBe(false);
    expect(fetch(`http://127.0.0.1:${s.port}/health`)).rejects.toThrow();
  });

  it("rejects requests without the bearer token", async () => {
    const s = start({
      scripts: () => [{ id: "candy", name: "Candy", recurring: false }],
    });
    const url = `http://127.0.0.1:${s.port}/scripts`;

    expect((await fetch(url)).status).toBe(401);
    const wrong = await fetch(url, {
      headers: { Authorization: `Bearer ${"0".repeat(64)}` },
    });
    expect(wrong.status).toBe(401);

    const ok = await fetch(url, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual([
      { id: "candy", name: "Candy", recurring: false },
    ]);
  });

  it("enqueues a script on POST /run", async () => {
    const calls: [string, unknown[] | undefined][] = [];
    const s = start({
      run: (scriptId, args) => {
        calls.push([scriptId, args]);
        return { itemId: "item-1", transcriptPath: "/runs/item-1.jsonl" };
      },
    });

    const res = await fetch(
      `http://127.0.0.1:${s.port}/run`,
      authed(s, "POST", { scriptId: "candy", args: [3] })
    );

    expect(await res.json()).toEqual({
      itemId: "item-1",
      transcriptPath: "/runs/item-1.jsonl",
    });
    expect(calls).toEqual([["candy", [3]]]);
  });

  it("passes record and adhoc from POST /run and returns the Recording folder", async () => {
    const calls: unknown[] = [];
    const s = start({
      run: (scriptId, args, options) => {
        calls.push([scriptId, args, options]);
        return {
          itemId: "item-1",
          transcriptPath: "/runs/item-1.jsonl",
          recordingPath: "/recordings/candy/1",
        };
      },
    });

    const recorded = await fetch(
      `http://127.0.0.1:${s.port}/run`,
      authed(s, "POST", { scriptId: "candy", record: true, adhoc: true })
    );
    await fetch(
      `http://127.0.0.1:${s.port}/run`,
      authed(s, "POST", { scriptId: "candy", record: "D:/rec/candy" })
    );
    await fetch(
      `http://127.0.0.1:${s.port}/run`,
      authed(s, "POST", { scriptId: "candy" })
    );

    expect(await recorded.json()).toEqual({
      itemId: "item-1",
      transcriptPath: "/runs/item-1.jsonl",
      recordingPath: "/recordings/candy/1",
    });
    expect(calls).toEqual([
      ["candy", undefined, { record: true, adhoc: true }],
      ["candy", undefined, { record: "D:/rec/candy", adhoc: false }],
      ["candy", undefined, { record: false, adhoc: false }],
    ]);
  });

  it("refuses a record that is neither a flag nor a folder", async () => {
    const s = start();

    const res = await fetch(
      `http://127.0.0.1:${s.port}/run`,
      authed(s, "POST", { scriptId: "candy", record: 1 })
    );

    expect(res.status).toBe(400);
  });

  it("cancels an item on POST /cancel/:id", async () => {
    const cancelled: string[] = [];
    const s = start({
      cancel: (itemId) => {
        cancelled.push(itemId);
        return itemId === "item-1";
      },
    });

    const hit = await fetch(
      `http://127.0.0.1:${s.port}/cancel/item-1`,
      authed(s, "POST")
    );
    const miss = await fetch(
      `http://127.0.0.1:${s.port}/cancel/nope`,
      authed(s, "POST")
    );

    expect(await hit.json()).toEqual({ cancelled: true });
    expect(await miss.json()).toEqual({ cancelled: false });
    expect(cancelled).toEqual(["item-1", "nope"]);
  });

  it("reports the queue on /status and cancels everything on /panic", async () => {
    const s = start({
      status: () => ({ queue: [], runningItem: { itemId: "item-1" } }),
      panic: () => ({ cancelledItemIds: ["item-1"] }),
    });

    const status = await fetch(`http://127.0.0.1:${s.port}/status`, authed(s));
    expect(await status.json()).toEqual({
      queue: [],
      runningItem: { itemId: "item-1" },
    });

    const panic = await fetch(
      `http://127.0.0.1:${s.port}/panic`,
      authed(s, "POST")
    );
    expect(await panic.json()).toEqual({ cancelledItemIds: ["item-1"] });
  });

  it("serves a run transcript on /runs/:id, 404 when missing", async () => {
    const transcript = path.join(root, "item-1.jsonl");
    await Bun.write(transcript, '{"phase":"start"}\n');
    const s = start({
      transcriptPath: (itemId) => path.join(root, `${itemId}.jsonl`),
    });

    const hit = await fetch(
      `http://127.0.0.1:${s.port}/runs/item-1`,
      authed(s)
    );
    expect(hit.headers.get("content-type")).toBe("application/x-ndjson");
    expect(await hit.text()).toBe('{"phase":"start"}\n');

    const miss = await fetch(`http://127.0.0.1:${s.port}/runs/nope`, authed(s));
    expect(miss.status).toBe(404);
    expect(await miss.json()).toEqual({ error: "transcript not found" });
  });

  describe("POST /game/<op>", () => {
    it("runs the Probe with the Game method's arguments and replies with its result", async () => {
      const calls: unknown[] = [];
      const s = start({
        probe: async (op, args) => {
          calls.push([op, args]);
          return { runId: "probe-1", result: [{ point: { x: 1, y: 2 } }] };
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/game/click`,
        authed(s, "POST", { args: [{ x: 1, y: 2 }, { times: 2 }] })
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("x-run-id")).toBe("probe-1");
      expect(await res.json()).toEqual([{ point: { x: 1, y: 2 } }]);
      expect(calls).toEqual([["click", [{ x: 1, y: 2 }, { times: 2 }]]]);
    });

    it("takes no arguments when the body has none", async () => {
      const calls: unknown[] = [];
      const s = start({
        probe: async (op, args) => {
          calls.push([op, args]);
          return { runId: "probe-1", result: { path: "/frames/a.png" } };
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/game/snapshot`,
        authed(s, "POST")
      );

      expect(await res.json()).toEqual({ path: "/frames/a.png" });
      expect(calls).toEqual([["snapshot", []]]);
    });

    it("refuses with 409 and the running Run's id when the Probe is refused", async () => {
      const s = start({
        probe: async () => ({ refusedBy: "item-7" }),
      });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/game/drag`,
        authed(s, "POST", {
          args: [
            { x: 0, y: 0 },
            { x: 5, y: 5 },
          ],
        })
      );

      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({
        error: "a Run is in progress",
        runId: "item-7",
      });
    });

    it("answers 404 for an op that is not a Probe", async () => {
      const s = start({
        probe: async () => {
          throw new Error("must not be called");
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/game/dragFor`,
        authed(s, "POST", { args: [] })
      );

      expect(res.status).toBe(404);
    });

    it("answers 400 when args is not a list", async () => {
      const s = start();

      const res = await fetch(
        `http://127.0.0.1:${s.port}/game/look`,
        authed(s, "POST", { args: { image: "x" } })
      );

      expect(res.status).toBe(400);
    });

    it("answers 400 with the code for a bad request from the Game", async () => {
      const s = start({
        probe: async () => {
          throw Object.assign(new Error("Image file not found: x.png"), {
            code: "not-found-file",
          });
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/game/look`,
        authed(s, "POST", { args: [{ image: "x" }] })
      );

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "Image file not found: x.png",
        code: "not-found-file",
      });
    });

    it("needs the bearer token", async () => {
      const s = start();

      const res = await fetch(`http://127.0.0.1:${s.port}/game/snapshot`, {
        method: "POST",
      });

      expect(res.status).toBe(401);
    });
  });

  it("answers 500 with the message when an action throws", async () => {
    const s = start({
      run: () => {
        throw new Error("unknown script");
      },
    });

    const res = await fetch(
      `http://127.0.0.1:${s.port}/run`,
      authed(s, "POST", { scriptId: "nope" })
    );

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "unknown script" });
  });

  describe("GET /save", () => {
    const snapshot = {
      save: {
        data: { Sushi: "[[1,2]]", OptLacc: [0, 1] },
        companion: { l: ["27,1"] },
        lastUpdated: 4000,
      },
      lastUpdated: 4000,
      receivedAt: 5000,
      fromCache: false,
    };
    const freshness = { lastUpdated: 4000, receivedAt: 5000, fromCache: false };

    it("answers the latest Save with its freshness", async () => {
      const s = start({ save: () => snapshot });

      const res = await fetch(`http://127.0.0.1:${s.port}/save`, authed(s));

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(snapshot);
    });

    it("answers one top-level key of the Save's data with the freshness", async () => {
      const s = start({ save: () => snapshot });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/save/Sushi`,
        authed(s)
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        key: "Sushi",
        value: "[[1,2]]",
        ...freshness,
      });
    });

    it("answers the companion document under its envelope key", async () => {
      const s = start({ save: () => snapshot });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/save/companion`,
        authed(s)
      );

      expect(await res.json()).toEqual({
        key: "companion",
        value: { l: ["27,1"] },
        ...freshness,
      });
    });

    it("answers 404 for a key the Save does not have", async () => {
      const s = start({ save: () => snapshot });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/save/Nope`,
        authed(s)
      );

      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        error: "the Save has no key Nope",
        ...freshness,
      });
    });

    it("answers 503 with a reason while there is no Save", async () => {
      const s = start();

      for (const route of ["/save", "/save/Sushi"]) {
        const res = await fetch(
          `http://127.0.0.1:${s.port}${route}`,
          authed(s)
        );
        expect(res.status).toBe(503);
        expect(await res.json()).toEqual({
          error:
            "no Save yet: the view has not sent one (signed out, or its first Save has not loaded)",
        });
      }
    });

    it("needs the bearer token", async () => {
      const s = start({ save: () => snapshot });

      expect((await fetch(`http://127.0.0.1:${s.port}/save`)).status).toBe(401);
    });
  });
});
