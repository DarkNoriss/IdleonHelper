# Running a dev app

Several checkouts of this repo can run a dev app on one machine at the same time. Each has its own view, and the port of the view's Vite dev server is how a dev app finds its own.

## The rule

- **Port 5173 stays with the app that runs the Autos.** It is the default, so that app sets nothing.
- **Every other dev app sets its own port** in `IDLEON_HELPER_VIEW_PORT`, on every command that starts it. Pick a free port from 1024 to 65535 that no other session uses, such as 5174 and up.

```bash
IDLEON_HELPER_VIEW_PORT=5180 bun dev
IDLEON_HELPER_VIEW_PORT=5180 bun run start
```

```powershell
$env:IDLEON_HELPER_VIEW_PORT = "5180"; bun dev
```

Do not start or stop a Vite server or an app that is not yours.

## Why

`vite.config.ts` serves the view on that port, strictly: when the port is taken, Vite stops with an error and picks no other. A dev build's main process (`resolveViewUrl` in `src/bun/index.ts`) looks for a dev server on the same port and loads the page from whatever answers there; when nothing answers, it loads its own built view. It does not check whose server answered.

So with the port left at 5173 in two checkouts:

- `bun run start` in the second one shows the first one's page code, not its branch's;
- `bun dev` in the second one fails to start Vite;
- the app that runs the Autos, restarted while another checkout's Vite holds 5173, fails to start its Vite or shows the other checkout's page.

With its own port and no Vite there, a dev app shows its own built view. Its log says which it loaded: `Loading the view from the Vite dev server: http://localhost:<port>` or `No Vite dev server at http://localhost:<port>; loading the built view`.

A value that is no port stops the start with a line that names the env var. It never falls back to 5173.

## Not known

Whether the env var reaches the main process through `electrobun dev` is **unknown**: it has not been tried in a running dev app yet (#719).
