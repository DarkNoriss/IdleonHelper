import path from "node:path";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { electrobunViteAliases } from "./.hutch/devkit/api/config/electrobun-vite";

const src = (dir: string): string => path.resolve(import.meta.dirname, dir);

export default defineConfig({
  root: src("src/mainview"),
  build: {
    outDir: src("dist"),
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  resolve: {
    alias: [
      ...electrobunViteAliases(src(".hutch/devkit")),
      { find: /^@\/parsers\/?(.*)$/, replacement: src("src/parsers/$1") },
      { find: /^@\/types\/?(.*)$/, replacement: src("src/types/$1") },
      { find: /^@\/shared\/?(.*)$/, replacement: src("src/shared/$1") },
      { find: "@", replacement: src("src/mainview") },
    ],
  },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
});
