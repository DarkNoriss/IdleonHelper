import path from "node:path";
import type { ElectrobunConfig } from "electrobun/bun";
import { version } from "./package.json";

export default {
  app: {
    name: "IdleonHelper",
    // Pinned: Electrobun keys user data (and so the Firebase sign-in) on it.
    identifier: "com.idleon.helper",
    version,
  },
  build: {
    bun: {
      entrypoint: "src/bun/index.ts",
      alias: {
        "@/shared": "./src/shared",
        "@/types": "./src/types",
      },
    },
    copy: {
      "dist/index.html": "views/mainview/index.html",
      "dist/assets": "views/mainview/assets",
      "resources/backend": "backend",
      "resources/assets": "assets",
      "out/workers": "workers",
    },
    watchIgnore: ["dist/**", "out/**"],
    win: {
      bundleCEF: false,
      icon: "resources/icon.ico",
    },
  },
  // Copied into build.json and read through BuildConfig. Dev builds log into
  // this checkout's logs/ folder (the dev log file sink). Resolved from the
  // config file, because Electrobun evaluates it with a temp-folder cwd.
  runtime:
    process.env.ELECTROBUN_BUILD_ENV === "dev"
      ? { devLogDir: path.join(import.meta.dir, "logs") }
      : {},
  scripts: {
    preBuild: "scripts/build-worker.ts",
  },
} satisfies ElectrobunConfig;
