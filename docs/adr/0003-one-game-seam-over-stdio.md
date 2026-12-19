# Scripts reach the game through one Game seam, carried over the backend's stdio

Scripts no longer call 19 backend verbs through a global; each Run gets a Game, a small interface (look, wait for, classify, click, drag, scroll, key, snapshot, and the composite "click when seen") whose matcher kind, region and threshold are data on a Target. The Bun main process carries it to the backend as newline-delimited JSON over the backend process's stdin and stdout, one duplex stream: requests and replies by id, plus backend-pushed events (logs tagged with their Run) and a cancel message scoped to a Run. We do this to put wire format, defaults and polling in one module per side, to let the backend push, to stop the process-wide cancel, and to let scripts run under `bun test` against a Recording instead of the Game window.

## Considered Options

- **Keep the WebSocket on a fixed localhost port.** Rejected. Duplex already, but it needs a fixed port (5000 or 5001) that another program can hold, a connect-and-retry dance at startup, and ASP.NET in the backend just to serve one socket. It also checks no Origin, so any web page open in the user's browser can connect to `ws://localhost:5000/ws` and send clicks to the game. A child process's stdio has none of these problems, lives and dies with the process, and is no slower for messages of this size. The user had said "sockets probably"; what was wanted was a fast, two-way stream, which stdio is.
- **A step language** (send the backend a small program of looks, waits, branches and clicks). Rejected for now: control flow stays in TypeScript, where scripts are tested and read. Only fixed composites ("wait for a Target", "click it when seen") move into the backend, and more can be added without a protocol break.
- **Generate the wire types from one schema.** Rejected for now: with about ten message kinds instead of 19 verbs and camelCase on both sides, hand-writing each side once is cheaper than a codegen step. Shared JSON fixtures, checked under `bun test`, keep the two sides honest.

## Consequences

- The backend writes nothing but protocol messages to stdout. Its own logs travel as log events; stderr is kept for crashes and native-library noise, which the main process still forwards to the logger.
- Polling for a Target happens in the backend only, for single and multi-Target waits alike.
- Every request carries its Run id and its own deadline, derived from what it was asked to do; the fixed 30 s client timeout goes. Cancelling a Run stops only that Run's in-flight requests, and a cancelled input step releases any mouse button it holds.
- Whether the backend stays on C# is a separate decision. This seam and its stdio protocol are meant to survive that change unaltered.
