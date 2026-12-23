import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const src = (dir: string) =>
  path.resolve(import.meta.dirname, "../../src", dir);
export default defineConfig({
  root: import.meta.dirname,
  server: { port: 5198, strictPort: true, open: false },
  build: {
    outDir: path.resolve(import.meta.dirname, "../../dist/construction-page"),
    emptyOutDir: true,
  },
  resolve: {
    alias: [
      {
        find: /^@\/(parsers|types|shared)\/?(.*)$/,
        replacement: `${src("")}/$1/$2`,
      },
      { find: "@", replacement: src("mainview") },
    ],
  },
  plugins: [react(), tailwindcss()],
});
