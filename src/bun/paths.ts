import { join } from "node:path";
import { PATHS } from "electrobun/bun";

// Files shipped with build.copy land under Resources/app/ in both dev and
// packaged bundles. Resolve them from Electrobun's resources path, never from
// import.meta.dirname or the cwd (the launcher's cwd is bin/).
const appResourcesDir = (): string => join(PATHS.RESOURCES_FOLDER, "app");

export const backendDir = (): string => join(appResourcesDir(), "backend");

export const assetsDir = (): string => join(appResourcesDir(), "assets");

export const workersDir = (): string => join(appResourcesDir(), "workers");
