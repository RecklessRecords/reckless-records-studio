const { spawnSync } = require("node:child_process");
const path = require("node:path");

const files = ["main.cjs", "preload.cjs", "src/app.js"];
let failed = false;

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", path.resolve(file)], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(`\n[SYNTAX ERROR] ${file}\n`);
    process.stderr.write(result.stderr || result.stdout || "Node syntax check failed.\n");
  } else {
    process.stdout.write(`[OK] ${file}\n`);
  }
}

if (failed) process.exitCode = 1;
