import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const src = (dir: string) =>
  path.resolve(import.meta.dirname, "../../src", dir);
export default defineConfig({
  root: import.meta.dirname,
  server: { port: 5201, strictPort: true, open: false },
  build: {
    outDir: path.resolve(import.meta.dirname, "../../dist/alchemy-page"),
    emptyOutDir: true,
  },
  resolve: {
    alias: [
      // LATE=<json>: a real account in place of the made-up one; it is never committed.
      ...(process.env.LATE
        ? [{ find: "./prototype-late.json", replacement: process.env.LATE }]
        : []),
      {
        find: /^@\/(parsers|types|shared)\/?(.*)$/,
        replacement: `${src("")}/$1/$2`,
      },
      { find: "@", replacement: src("mainview") },
    ],
  },
  plugins: [react(), tailwindcss()],
});
