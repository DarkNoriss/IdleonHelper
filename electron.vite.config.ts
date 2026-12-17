import path from "node:path";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

export default defineConfig({
  main: {
    resolve: {
      alias: [
        {
          find: /^@\/shared\/?(.*)$/,
          replacement: path.resolve(import.meta.dirname, "./src/shared/$1"),
        },
        {
          find: /^@\/types\/?(.*)$/,
          replacement: path.resolve(import.meta.dirname, "./src/types/$1"),
        },
      ],
    },
    build: {
      rollupOptions: {
        input: {
          index: path.resolve(import.meta.dirname, "./src/main/index.ts"),
          "workers/construction-solver.worker": path.resolve(
            import.meta.dirname,
            "./src/main/workers/construction-solver.worker.ts"
          ),
        },
        external: ["ws", "bufferutil", "utf-8-validate"],
      },
    },
  },
  preload: {},
  renderer: {
    resolve: {
      alias: [
        {
          find: /^@\/parsers\/?(.*)$/,
          replacement: path.resolve(import.meta.dirname, "./src/parsers/$1"),
        },
        {
          find: /^@\/types\/?(.*)$/,
          replacement: path.resolve(import.meta.dirname, "./src/types/$1"),
        },
        {
          find: /^@\/shared\/?(.*)$/,
          replacement: path.resolve(import.meta.dirname, "./src/shared/$1"),
        },
        {
          find: "@",
          replacement: path.resolve(import.meta.dirname, "./src/renderer/src"),
        },
      ],
    },
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
    ],
  },
});
