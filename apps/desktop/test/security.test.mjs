import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("renderer integration keeps Node APIs isolated", async () => {
  const main = await readFile(new URL("../main.cjs", import.meta.url), "utf8");
  const preload = await readFile(
    new URL("../preload.cjs", import.meta.url),
    "utf8",
  );
  assert.match(main, /contextIsolation: true/);
  assert.match(main, /nodeIntegration: false/);
  assert.match(preload, /contextBridge\.exposeInMainWorld/);
  assert.doesNotMatch(preload, /ipcRenderer\s*:/);
});
