// Makes the test data in `leveldb/` beside this file: a localStorage that
// Chromium itself wrote, so that a mistake cannot hide in both a writer and the
// reader of ours. Everything in it is made up.
//
// Usage: bun src/bun/local-save/testing/make-leveldb.ts [path to chrome.exe]
//
// It starts a headless browser of its own, once per state of the save, on an
// empty profile in the temp folder. A start turns the last run's log into a
// table, so the last state is in a `.log` and the ones before it in `.ldb`
// files. Only those are kept: Chromium's `LOG` holds the profile's path, and
// with it the Windows user name. The script checks that no kept file has it.
//
// `local-save.test.ts` pins the file names and the values. A new run may number
// the files otherwise; adjust the test then.

import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SAVES } from "./made-up-saves";

const browser =
  process.argv[2] ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const out = path.join(import.meta.dir, "leveldb");
const temp = mkdtempSync(path.join(tmpdir(), "made-up-local-save-"));
const profile = path.join(temp, "profile");
const page = path.join(temp, "page.html");

/** What each run stores: first something that is no save, then the states of the save. */
const runs: readonly (readonly [key: string, value: string])[] = [
  ["made-up-setting", "1"],
  ...SAVES.map((save) => ["file:///made-up/index.html:mySave", save] as const),
];

try {
  for (const [key, value] of runs) {
    writeFileSync(
      page,
      `<!doctype html><script>localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)}); document.title = "stored";</script>`
    );
    const run = Bun.spawnSync(
      [
        browser,
        "--headless",
        "--disable-gpu",
        "--no-first-run",
        "--disable-extensions",
        `--user-data-dir=${profile}`,
        "--dump-dom",
        pathToFileURL(page).href,
      ],
      { stdin: "ignore", timeout: 60_000 }
    );
    if (!run.stdout.toString().includes("<title>stored</title>")) {
      throw new Error(`the browser stored nothing (exit code ${run.exitCode})`);
    }
  }

  const written = path.join(profile, "Default", "Local Storage", "leveldb");
  const names = readdirSync(written).filter((n) => /^\d+\.(log|ldb)$/.test(n));
  const user = userInfo().username.toLowerCase();
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const name of names) {
    const bytes = readFileSync(path.join(written, name));
    for (const encoding of ["latin1", "utf16le"] as const) {
      if (bytes.toString(encoding).toLowerCase().includes(user)) {
        throw new Error(`${name} holds the Windows user name`);
      }
    }
    copyFileSync(path.join(written, name), path.join(out, name));
    console.log(`${name}: ${bytes.length} bytes`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 10 });
}
