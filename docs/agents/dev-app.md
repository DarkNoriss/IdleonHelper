# Running a dev app

Several checkouts of this repo can run a dev app on one machine at the same time. Each has its own view, and the port of the view's Vite dev server is how a dev app finds its own. Each also keeps what it remembers in a data folder.

## The rule

- **The app that runs the Autos keeps port 5173 and the default data folder.** Both are the defaults, so that app sets nothing.
- **Every other dev app sets its own port** in `IDLEON_HELPER_VIEW_PORT`, on every command that starts it. Pick a free port from 1024 to 65535 that no other session uses, such as 5174 and up.
- **A second dev app uses its own data folder.** The app has no setting of its own for it: the folder is `%LOCALAPPDATA%\com.idleon.helper\<channel>`, so set `LOCALAPPDATA` to an empty folder of yours for that one process. The settings and what the Autos remember are not there.
- **The sign-in is one for all of them** (ADR 0122). It is in the user's profile folder, so your own data folder has it too: the app starts signed in, on any port. **Never sign out in your dev app**: that signs out every build on the PC, the one that runs the Autos too, at its next start. A build from before ADR 0122 keeps a sign-in of its own.

```bash
LOCALAPPDATA="C:/path/to/your/own/folder" IDLEON_HELPER_VIEW_PORT=5180 bun run start
```

```powershell
$env:LOCALAPPDATA = "C:\path\to\your\own\folder"; $env:IDLEON_HELPER_VIEW_PORT = "5180"; bun run start
```

Set both in the shell that starts the app only, never for the machine or the user.

Do not start or stop a Vite server or an app that is not yours.

## Why

`vite.config.ts` serves the view on that port, strictly: when the port is taken, Vite stops with an error and picks no other. A dev build's main process (`resolveViewUrl` in `src/bun/index.ts`) looks for a dev server on the same port and loads the page from whatever answers there; when nothing answers, it loads its own built view. It does not check whose server answered.

So with the port left at 5173 in two checkouts:

- `bun run start` in the second one shows the first one's page code, not its branch's;
- `bun dev` in the second one fails to start Vite;
- the app that runs the Autos, restarted while another checkout's Vite holds 5173, fails to start its Vite or shows the other checkout's page.

With its own port and no Vite there, a dev app shows its own built view. Its log says which it loaded: `Loading the view from the Vite dev server: http://localhost:<port>` or `No Vite dev server at http://localhost:<port>; loading the built view`.

A value that is no port stops the start with a line that names the env var. It never falls back to 5173.

## What was tried

On Windows, 2026-12-25 (#719), with `IDLEON_HELPER_VIEW_PORT=5180` and `LOCALAPPDATA` set to an empty folder, while another checkout's Vite held 5173:

- `bun run start` with no Vite on 5180 logged `No Vite dev server at http://localhost:5180; loading the built view`.
- With `bun run dev:view` running first (Vite said `Local: http://localhost:5180/`), `bun run start` logged `Loading the view from the Vite dev server: http://localhost:5180`.
- The app made `com.idleon.helper\dev` in the folder `LOCALAPPDATA` named.

So both env vars reach the main process through `electrobun dev`. Not tried: `bun dev` as one command, macOS or Linux, and a start from a second data folder that takes the shared sign-in.
