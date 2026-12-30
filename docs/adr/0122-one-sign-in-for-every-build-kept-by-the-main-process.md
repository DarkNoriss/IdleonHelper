# One sign-in for every build, kept by the main process

_#825. Amends ADR 0007, which rejected a refresh token on disk as a price of Firebase in the main process. The token is on disk now, sealed; Firebase stays in the view._

Firebase keeps its sign-in in the window's storage. That storage is per address the view loads from and per data folder, so a dev build on another port, the built view and the installed app each asked for a sign-in of their own. Now there is one **Shared sign-in**: a sign-in in any build is found by all the others at their next start.

## What is kept, and where

- **Google's refresh token, and nothing else.** The main process gets it at the end of the device-code flow it already ran. At a start it changes it for a fresh ID token, and only that goes to the view, over the RPC that already carried it. The view signs in to Firebase with it, as before.
- **In `%USERPROFILE%\.idleon-helper\sign-in.dat`.** Not in the app's data folder, which is per build. Not anywhere in `AppData` either: Windows redirects that for an app started from inside a packaged one. Tried on 2026-12-30, from a shell inside the Claude app: a file written to `%LOCALAPPDATA%` and one to `%APPDATA%` landed under `AppData\Local\Packages\…\LocalCache`, a file in the profile folder stayed where it was written.
- **Sealed with DPAPI for the current Windows user**, before it touches the disk. Another user, or the disk in another PC, cannot open it. **Any program that runs as this user can**: that is as safe as the Firebase sign-in in the window's storage was, which is not sealed at all, and no safer. The token gives `email profile` and a sign-in to the game's Firebase project, nothing else of the Google account.
- **The main process calls `crypt32.dll` itself, through `bun:ffi`** (`src/bun/auth/secret-box.ts`). It adds no package, and the token never leaves the process. A seal or an open took under 10 ms, with the library load.

It is in no log line, no URL, no app state, and no route of the dev command server. A log line of the device-code flow that could have held a token reply no longer has the reply in it.

## How it behaves

- **A window asks at every start**, also when Firebase kept a sign-in there, and follows the answer: signed in, to the account of the shared one; signed out, when its own sign-in was the shared one. It remembers which with a mark in its own storage. A sign-in from before this change has no mark and stays, for that window only, until somebody signs in anew.
- **The sign-in button** of a window that is signed out asks for the shared one first, then for consent.
- **A sign-out removes the file.** A build that runs at that moment stays signed in until its next start.
- **A file this user cannot open is no sign-in**, and the next sign-in replaces it. A file that could not be _read_ for a moment, or Google out of reach, is no answer: the window keeps what it has.
- **A token Google revoked is removed**, unless another build has put a new one there meanwhile, which is then tried.
- **A write goes to a file with a name of its own and is renamed into place**, so two builds never leave half a file.
- **When nothing can be kept** (no refresh token in the reply, a full disk), the sign-in stands for that window as it did before, and an older file is removed, as it could be of another account.

## Considered

- **The Windows Credential Manager** (`CredWrite`, or `Bun.secrets`). Not taken: it protects no more than DPAPI for programs of the same user, and the issue asks for one file, whose writes, damage and removal can be tested in a folder.
- **DPAPI in the C# backend.** Rejected: the token would cross the backend's protocol, and a sign-in would wait for the backend to run.
- **Keep Firebase's own sign-in, copied from window to window.** Rejected: it is Firebase's private format, and more than a build needs.
- **Firebase's sign-in only in memory, so the file is the one truth.** Rejected: a start without a network, or a file that could not be written, would sign out the app that runs the **Autos**.
- **Revoke the token at Google on a sign-out.** Rejected: Google takes the whole grant back with it, and the OAuth client is the game's own, so it could sign the player out of the game too (`guess`).
- **Sign out the builds that run at once**, by watching the file. Not done: the wanted outcome is about starts. It can be added.

## Not verified

- No real account was used. That Google's reply to a refresh holds an ID token for the scopes `email profile`, as its reply to the device-code flow does, is a `guess`. If it does not, the app asks for a sign-in as before, and the log says `no_id_token`.
- How long Google keeps the refresh token of this client good is unknown.
- Outside Windows nothing is kept, and each window has its own sign-in as before.
