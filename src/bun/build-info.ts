import { BuildConfig } from "electrobun/bun";

// Replaces Electron's app.isPackaged and @electron-toolkit's is.dev. The dev
// channel is every unpackaged build: `bun dev`, `bun run start` and the gate's
// `electrobun build --env=dev`.
export const isDevBuild = (): boolean => !BuildConfig.getSync().isPackaged;
