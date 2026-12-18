# Electrobun replaces Electron, and auto-update goes with it

The desktop shell moves from Electron to Electrobun: the main process runs on Bun, the React GUI runs in Electrobun's webview and talks to it over Electrobun RPC, and the electron-vite boilerplate (electron, electron-vite, electron-builder, `@electron-toolkit/*`) is removed rather than ported. We take Electrobun to put the whole app, not just the dev toolchain, on Bun (ADR 0001) and to drop Electron's weight and boilerplate. The cost is a younger framework and losing the working electron-updater flow: auto-update is removed outright, code and config, and the app reports version 0.0.0 until a new update mechanism is designed as a separate effort.

## Consequences

- ADR 0001's notes that Bun runs "the electron-vite and electron-builder steps" and that the shipped app "runs on Electron's embedded Node" no longer hold: both the toolchain and the shipped runtime are Bun.
- No Electrobun build is published until the future update effort lands. Installed Electron copies stay on v0.79.6 and the 0.0.0 build is only run locally, so the first build a user installs by hand (after uninstalling the Electron app) already updates itself from an in-app button.
- React stays as the GUI framework.
