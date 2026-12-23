import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { errorMessage } from "../../shared/error-message";
import {
  isInputProbe,
  isProbeOp,
  type ProbeOp,
  type ProbeOptions,
  type TemplateRequest,
} from "../game/probe";
import type { SaveSnapshot } from "../save/save-holder";
import { logger } from "../utils/logger";
import type { PanicResult } from "./panic-exit";

export type RegisteredScript = { id: string; name: string; recurring: boolean };

/** How `POST /run` runs the script, from its body. */
export type RunOptions = {
  /**
   * Record the Run (#196): `true` into a new folder the app picks, a string
   * into that folder. The reply's `recordingPath` names the folder.
   */
  record: boolean | string;
  /** Run at once outside the Queue instead of enqueueing it. */
  adhoc: boolean;
};

/** What the endpoints act on; the app wires these to the queue engine. */
export type CommandActions = {
  scripts: () => RegisteredScript[];
  run: (
    scriptId: string,
    args: unknown[] | undefined,
    options: RunOptions
  ) => { itemId: string; transcriptPath: string; recordingPath?: string };
  /** Removes the item; true if it was queued or running. */
  cancel: (itemId: string) => boolean;
  panic: () => PanicResult;
  status: () => unknown;
  transcriptPath: (itemId: string) => string;
  /** The Save holder's latest Save, or null when the view has sent none. */
  save: () => SaveSnapshot | null;
  /**
   * Runs one Probe (ADR 0006) as its own ad-hoc Run: the Game method's
   * arguments in, its result out, or the id of the Run that refuses it.
   * `options.frame` makes a read Probe work on that saved Frame file.
   */
  probe: (
    op: ProbeOp,
    args: unknown[],
    options: ProbeOptions
  ) => Promise<ProbeOutcome>;
};

const NO_SAVE =
  "no Save yet: the view has not sent one (signed out, or its first Save has not loaded)";

/** The envelope fields `/save/<key>` answers besides the keys of `data`. */
const ENVELOPE_KEYS = new Set(["companion"]);

/**
 * `GET /save` and `GET /save/<key>`: the whole Save, or one top-level key of
 * its `data` (or the envelope's `companion`), with the freshness fields.
 */
const saveReply = (snapshot: SaveSnapshot | null, key?: string): Response => {
  if (snapshot === null) {
    return json(503, { error: NO_SAVE });
  }
  if (key === undefined) {
    return json(200, snapshot);
  }
  const { save, lastUpdated, receivedAt, fromCache } = snapshot;
  const freshness = { lastUpdated, receivedAt, fromCache };
  const data = save.data as Record<string, unknown> | undefined;
  if (data !== undefined && Object.hasOwn(data, key)) {
    return json(200, { key, value: data[key], ...freshness });
  }
  if (ENVELOPE_KEYS.has(key) && Object.hasOwn(save, key)) {
    return json(200, {
      key,
      value: (save as Record<string, unknown>)[key],
      ...freshness,
    });
  }
  return json(404, { error: `the Save has no key ${key}`, ...freshness });
};

const isRect = (value: unknown): boolean => {
  const r = value as Record<string, unknown> | null;
  return (
    typeof r === "object" &&
    r !== null &&
    [r.x, r.y, r.width, r.height].every(Number.isInteger) &&
    (r.width as number) > 0 &&
    (r.height as number) > 0
  );
};

/**
 * `frame` from a Probe's body: absent, or the absolute path of a saved Frame
 * file; a string error when it is neither.
 */
const frameOption = (frame: unknown): ProbeOptions | string => {
  if (frame === undefined) {
    return {};
  }
  return typeof frame === "string" && path.isAbsolute(frame)
    ? { frame }
    : "frame must be the absolute path of a saved Frame PNG";
};

/**
 * `POST /templates` body checks, made before any Run starts: the template
 * request, or why it is refused.
 */
const templateRequest = (
  body: Record<string, unknown>
): TemplateRequest | string => {
  const { region, saveTo, matcher, overwrite } = body;
  if (
    typeof saveTo !== "string" ||
    !path.isAbsolute(saveTo) ||
    path.extname(saveTo).toLowerCase() !== ".png"
  ) {
    return "saveTo must be an absolute path to a .png file";
  }
  if (!isRect(region)) {
    return "region must be { x, y, width, height } with a positive size";
  }
  if (overwrite !== undefined && typeof overwrite !== "boolean") {
    return "overwrite must be true or false";
  }
  if (overwrite !== true && existsSync(saveTo)) {
    return `${saveTo} already exists; pass overwrite: true to replace it`;
  }
  return {
    region: region as TemplateRequest["region"],
    saveTo,
    ...(matcher === undefined
      ? {}
      : { matcher: matcher as NonNullable<TemplateRequest["matcher"]> }),
    ...(overwrite === undefined ? {} : { overwrite }),
  };
};

export type ProbeOutcome =
  | { runId: string; result: unknown }
  | { refusedBy: string };

/** Game error codes that mean the request itself was wrong. */
const BAD_REQUEST_CODES: ReadonlySet<unknown> = new Set([
  "bad-request",
  "not-found-file",
]);

/** The engine takes no ad-hoc Run now: the game is being restarted (#457). */
const REFUSED_CODE = "adhoc-refused";

const codeOf = (error: unknown): unknown =>
  (error as { code?: unknown } | null)?.code;

export type CommandServer = {
  port: number;
  token: string;
  /** Synchronous: safe to call from `before-quit`. */
  stop: () => void;
};

const json = (status: number, body: unknown): Response =>
  Response.json(body, { status });

const authorized = (req: Request, token: string): boolean => {
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${token}`);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Starts the dev command server on 127.0.0.1 with an ephemeral port and
 * writes `dev-token` and `dev-port` into `dataDir` for agents to read.
 */
export const startCommandServer = (options: {
  dataDir: string;
  version: string;
  actions: CommandActions;
}): CommandServer => {
  const { dataDir, version, actions } = options;
  const token = randomBytes(32).toString("hex");
  const tokenFile = path.join(dataDir, "dev-token");
  const portFile = path.join(dataDir, "dev-port");
  let port = 0;

  const handle = async (req: Request): Promise<Response> => {
    const { pathname } = new URL(req.url);
    const { method } = req;

    if (pathname === "/health" && method === "GET") {
      return json(200, { ok: true, port, appVersion: version });
    }

    if (!authorized(req, token)) {
      return json(401, {});
    }

    if (pathname === "/scripts" && method === "GET") {
      return json(200, actions.scripts());
    }

    if (pathname === "/run" && method === "POST") {
      const body = (await req.json()) as {
        scriptId: string;
        args?: unknown[];
        record?: unknown;
        adhoc?: unknown;
      };
      const record = body.record ?? false;
      if (typeof record !== "boolean" && typeof record !== "string") {
        return json(400, { error: "record must be true, false or a folder" });
      }
      return json(
        200,
        actions.run(body.scriptId, body.args, {
          record,
          adhoc: body.adhoc === true,
        })
      );
    }

    const cancelMatch = pathname.match(/^\/cancel\/([^/]+)$/);
    if (cancelMatch && method === "POST") {
      return json(200, { cancelled: actions.cancel(cancelMatch[1]!) });
    }

    if (pathname === "/panic" && method === "POST") {
      return json(200, actions.panic());
    }

    if (pathname === "/status" && method === "GET") {
      return json(200, actions.status());
    }

    if (pathname === "/save" && method === "GET") {
      return saveReply(actions.save());
    }

    const saveMatch = pathname.match(/^\/save\/([^/]+)$/);
    if (saveMatch && method === "GET") {
      return saveReply(actions.save(), decodeURIComponent(saveMatch[1]!));
    }

    const runMatch = pathname.match(/^\/runs\/([^/]+)$/);
    if (runMatch && method === "GET") {
      const file = Bun.file(actions.transcriptPath(runMatch[1]!));
      if (!(await file.exists())) {
        return json(404, { error: "transcript not found" });
      }
      return new Response(await file.text(), {
        headers: { "Content-Type": "application/x-ndjson" },
      });
    }

    const gameMatch = pathname.match(/^\/game\/([^/]+)$/);
    if (gameMatch && method === "POST") {
      return probe(gameMatch[1]!, req);
    }

    if (pathname === "/templates" && method === "POST") {
      const text = await req.text();
      const body = (text === "" ? {} : JSON.parse(text)) as Record<
        string,
        unknown
      >;
      const options = frameOption(body.frame);
      const cut = templateRequest(body);
      const refusal = typeof options === "string" ? options : cut;
      if (typeof refusal === "string") {
        return json(400, { error: refusal });
      }
      return runProbe("template", [cut], options as ProbeOptions);
    }

    return json(404, { error: "not found" });
  };

  const probe = async (op: string, req: Request): Promise<Response> => {
    if (!isProbeOp(op)) {
      return json(404, { error: `no Probe ${op}` });
    }
    const text = await req.text();
    const body = (text === "" ? {} : JSON.parse(text)) as {
      args?: unknown;
      frame?: unknown;
    };
    const args = body.args ?? [];
    if (!Array.isArray(args)) {
      return json(400, { error: "args must be the Game method's arguments" });
    }
    const options = frameOption(body.frame);
    if (typeof options === "string") {
      return json(400, { error: options });
    }
    if (options.frame !== undefined && isInputProbe(op)) {
      return json(400, { error: `frame is for read Probes, not ${op}` });
    }
    return runProbe(op, args, options);
  };

  const runProbe = async (
    op: ProbeOp,
    args: unknown[],
    options: ProbeOptions
  ): Promise<Response> => {
    try {
      const outcome = await actions.probe(op, args, options);
      if ("refusedBy" in outcome) {
        return json(409, {
          error: "a Run is in progress",
          runId: outcome.refusedBy,
        });
      }
      return Response.json(outcome.result ?? null, {
        headers: { "X-Run-Id": outcome.runId },
      });
    } catch (error) {
      const code = codeOf(error);
      const status = BAD_REQUEST_CODES.has(code)
        ? 400
        : code === REFUSED_CODE
          ? 409
          : 500;
      return json(status, {
        error: errorMessage(error),
        ...(typeof code === "string" ? { code } : {}),
      });
    }
  };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (req) => {
      try {
        return await handle(req);
      } catch (error) {
        const message = errorMessage(error);
        if (codeOf(error) === REFUSED_CODE) {
          return json(409, { error: message, code: REFUSED_CODE });
        }
        logger.error(`dev: unhandled request error - ${message}`);
        return json(500, { error: message });
      }
    },
  });

  port = server.port ?? 0;

  mkdirSync(dataDir, { recursive: true });
  writeFileSync(tokenFile, token, { mode: 0o600 });
  writeFileSync(portFile, String(port));

  return {
    port,
    token,
    stop: () => {
      server.stop(true);
      for (const file of [tokenFile, portFile]) {
        try {
          unlinkSync(file);
        } catch {
          // May not exist.
        }
      }
    },
  };
};
