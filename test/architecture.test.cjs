const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const main = fs.readFileSync("main.cjs", "utf8");
const preload = fs.readFileSync("preload.cjs", "utf8");

test("Electron main window keeps renderer isolation enabled", () => {
  assert.match(main, /contextIsolation:\s*true/);
  assert.match(main, /nodeIntegration:\s*false/);
  assert.match(main, /sandbox:\s*true/);
});

test("local renderer server binds only to loopback", () => {
  assert.match(main, /listen\(41739,\s*["']127\.0\.0\.1["']/);
});

test("laut.fm credentials are encrypted with Electron safeStorage", () => {
  assert.match(main, /safeStorage\.encryptString/);
  assert.match(main, /safeStorage\.decryptString/);
  assert.match(main, /isEncryptionAvailable/);
});

test("preload exposes a controlled bridge instead of raw ipcRenderer", () => {
  assert.match(preload, /contextBridge\.exposeInMainWorld\(["']studioInfo["']/);
  assert.doesNotMatch(preload, /exposeInMainWorld\(["']ipcRenderer["']/);
  assert.doesNotMatch(preload, /exposeInMainWorld\(["']require["']/);
});
