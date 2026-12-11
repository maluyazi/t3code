import { spawnSync } from "node:child_process";

const roots = [
  "infra/go-mongo/cmd",
  "infra/go-mongo/pkg",
  "infra/go-mongo/e2e",
  "services/lefit/cmd",
  "services/lefit/internal",
  "services/lefit/e2e",
];
const result = spawnSync("gofmt", ["-l", ...roots], { encoding: "utf8" });
if (result.error) throw result.error;
if (result.status !== 0) {
  process.stderr.write(result.stderr);
  process.exit(result.status ?? 1);
}
if (result.stdout.trim()) {
  console.error(`Go files need formatting:\n${result.stdout}`);
  process.exit(1);
}
