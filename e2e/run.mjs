import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const e2eDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(e2eDir, "..");

const args = new Set(process.argv.slice(2));
const onlyArg = process.argv.find((arg) => arg.startsWith("--only="));
const only = onlyArg ? onlyArg.slice("--only=".length) : "all";
const skipBuild = args.has("--skip-build");

const pnpmCmd = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

function runStep(title, cmd, cmdArgs, cwd = repoRoot) {
  console.log(`\n=== [E2E] ${title} ===`);
  const result = spawnSync(cmd, cmdArgs, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`Step "${title}" failed with exit code ${result.status}`);
  }
}

const summary = [];

function track(name, fn) {
  const start = Date.now();
  fn();
  const seconds = ((Date.now() - start) / 1000).toFixed(1);
  summary.push({ name, status: "PASS", seconds });
}

try {
  if (only === "all" || only === "go") {
    track("Go API E2E (infra/go-mongo + services/lefit)", () => {
      runStep("Go API E2E", pnpmCmd, ["test:go"]);
    });
  }

  if (only === "all" || only === "web") {
    if (!skipBuild) {
      track("Build Web production bundle", () => {
        runStep("Build Web", pnpmCmd, ["--filter", "@app/web", "build"]);
      });
    }
    track("Web E2E (Chrome + live Go API + built web dist)", () => {
      runStep("Web E2E", pnpmCmd, ["--dir", "e2e", "test:web"]);
    });
  }

  if (only === "all" || only === "desktop") {
    if (!skipBuild) {
      track("Compile Desktop unpacked binary (electron-builder --dir)", () => {
        runStep("Compile Desktop", pnpmCmd, [
          "--filter",
          "@app/desktop",
          "run",
          "build:dir",
        ]);
      });
    }
    track(
      "Desktop E2E (compiled Pace Fitness binary + app://local + safeStorage)",
      () => {
        runStep("Desktop E2E", pnpmCmd, ["--dir", "e2e", "test:desktop"]);
      },
    );
  }

  console.log("\n=== E2E Regression Summary ===");
  for (const item of summary) {
    console.log(`  [PASS] ${item.name} (${item.seconds}s)`);
  }
} catch (error) {
  console.error(`\n[FAIL] ${error.message}`);
  process.exit(1);
}
