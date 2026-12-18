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
  scripts: {
    preBuild: "scripts/build-worker.ts",
  },
} satisfies ElectrobunConfig;
