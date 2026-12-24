import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AdhocRefusedError } from "../queue/engine";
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

/** What the template Probe answers for a cut written to `saveTo`. */
const templateResult = (saveTo: string) => ({
  path: saveTo,
  frame: "/frames/000.png",
  check: { sightings: [{ point: { x: 25, y: 40 }, score: 1 }], best: 1 },
});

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

  it("has no way to turn the Game restart on, nor to try it now (#482)", async () => {
    const s = start();
    for (const path of [
      "restart",
      "freeze/restart",
      "freezeRestartSwitch",
      "freezeTryNow",
      "freeze/try-now",
      "game/restart",
      "game/closeGame",
      "game/startGame",
    ]) {
      const res = await fetch(
        `http://127.0.0.1:${s.port}/${path}`,
        authed(s, "POST", { on: true })
      );
      expect(res.status).toBe(404);
    }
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

    it("refuses a Probe and a Run with 409 while the game is being restarted", async () => {
      const refuse = () => {
        throw new AdhocRefusedError();
      };
      const s = start({ probe: async () => refuse(), run: refuse });

      for (const [path, body] of [
        ["game/click", { args: [{ x: 0, y: 0 }] }],
        ["run", { scriptId: "s1", adhoc: true }],
      ] as const) {
        const res = await fetch(
          `http://127.0.0.1:${s.port}/${path}`,
          authed(s, "POST", body)
        );
        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "adhoc-refused" });
      }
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

    it("runs a read Probe on the saved Frame named by `frame`", async () => {
      const calls: unknown[] = [];
      const s = start({
        probe: async (op, args, options) => {
          calls.push([op, args, options]);
          return { runId: "probe-1", result: null };
        },
      });
      const frame = path.join(root, "frames", "000.png");

      await fetch(
        `http://127.0.0.1:${s.port}/game/look`,
        authed(s, "POST", { args: [{ image: "x" }], frame })
      );
      await fetch(
        `http://127.0.0.1:${s.port}/game/snapshot`,
        authed(s, "POST", {})
      );
      const readSlots = await fetch(
        `http://127.0.0.1:${s.port}/game/readSlots`,
        authed(s, "POST", { args: [{ positions: [] }], frame })
      );

      expect(readSlots.status).toBe(200);
      expect(calls).toEqual([
        ["look", [{ image: "x" }], { frame }],
        ["snapshot", [], {}],
        ["readSlots", [{ positions: [] }], { frame }],
      ]);
    });

    it("answers 400 for a Frame on an input Probe or a Frame that is not an absolute path", async () => {
      const s = start({
        probe: async () => {
          throw new Error("must not be called");
        },
      });

      const input = await fetch(
        `http://127.0.0.1:${s.port}/game/click`,
        authed(s, "POST", {
          args: [{ x: 1, y: 2 }],
          frame: path.join(root, "f.png"),
        })
      );
      const relative = await fetch(
        `http://127.0.0.1:${s.port}/game/look`,
        authed(s, "POST", { args: [{ image: "x" }], frame: "frames/000.png" })
      );

      expect(input.status).toBe(400);
      expect(relative.status).toBe(400);
    });
  });

  describe("POST /templates", () => {
    const region = { x: 10, y: 20, width: 30, height: 40 };

    it("cuts the region through the template Probe and answers the path and its self-check", async () => {
      const calls: unknown[] = [];
      const s = start({
        probe: async (op, args, options) => {
          calls.push([op, args, options]);
          const [cut] = args as [{ saveTo: string }];
          return { runId: "probe-2", result: templateResult(cut.saveTo) };
        },
      });
      const saveTo = path.join(root, "assets", "new.png");
      const frame = path.join(root, "frames", "000.png");
      const matcher = {
        kind: "hsv",
        lower: { h: 0, s: 0, v: 200 },
        upper: { h: 180, s: 40, v: 255 },
      };

      const res = await fetch(
        `http://127.0.0.1:${s.port}/templates`,
        authed(s, "POST", { frame, region, matcher, saveTo })
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("x-run-id")).toBe("probe-2");
      expect(await res.json()).toEqual(templateResult(saveTo));
      expect(calls).toEqual([
        ["template", [{ region, saveTo, matcher }], { frame }],
      ]);
    });

    it("cuts from a fresh Frame when no Frame file is given, and passes overwrite", async () => {
      const calls: unknown[] = [];
      const s = start({
        probe: async (op, args, options) => {
          calls.push([op, args, options]);
          return { runId: "probe-3", result: null };
        },
      });
      const saveTo = path.join(root, "new.png");
      writeFileSync(saveTo, "old");

      const res = await fetch(
        `http://127.0.0.1:${s.port}/templates`,
        authed(s, "POST", { region, saveTo, overwrite: true })
      );

      expect(res.status).toBe(200);
      expect(calls).toEqual([
        ["template", [{ region, saveTo, overwrite: true }], {}],
      ]);
    });

    it("refuses a path that is not an absolute .png, an existing file, and a bad region, without a Run", async () => {
      const s = start({
        probe: async () => {
          throw new Error("must not be called");
        },
      });
      const existing = path.join(root, "old.png");
      writeFileSync(existing, "old");

      const refusals: [object, string][] = [
        [
          { region, saveTo: path.join(root, "new.jpg") },
          "saveTo must be an absolute path to a .png file",
        ],
        [
          { region, saveTo: "assets/new.png" },
          "saveTo must be an absolute path to a .png file",
        ],
        [
          { region, saveTo: existing },
          `${existing} already exists; pass overwrite: true to replace it`,
        ],
        [
          { region: { x: 0, y: 0 }, saveTo: path.join(root, "new.png") },
          "region must be { x, y, width, height } with a positive size",
        ],
      ];
      for (const [body, error] of refusals) {
        const res = await fetch(
          `http://127.0.0.1:${s.port}/templates`,
          authed(s, "POST", body)
        );
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error });
      }
    });

    it("answers 400 with the code when the backend refuses the cut", async () => {
      const s = start({
        probe: async () => {
          throw Object.assign(new Error("region is not inside the Frame"), {
            code: "bad-request",
          });
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${s.port}/templates`,
        authed(s, "POST", { region, saveTo: path.join(root, "new.png") })
      );

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "region is not inside the Frame",
        code: "bad-request",
      });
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
