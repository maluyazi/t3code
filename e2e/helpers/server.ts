import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const helpersDir = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(helpersDir, "../..");

let cachedServerBinary: string | undefined;

export function buildLefitServerBinary(): string {
  if (cachedServerBinary && fs.existsSync(cachedServerBinary)) {
    return cachedServerBinary;
  }
  const ext = process.platform === "win32" ? ".exe" : "";
  const outDir = path.join(os.tmpdir(), "t3code-e2e-bin");
  fs.mkdirSync(outDir, { recursive: true });
  const binaryPath = path.join(outDir, `lefit-server-${process.pid}${ext}`);

  const serviceDir = path.join(REPO_ROOT, "services", "lefit");
  const result = spawnSync("go", ["build", "-o", binaryPath, "./cmd/server"], {
    cwd: serviceDir,
    encoding: "utf8",
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(
      `Failed to build lefit-server:\n${result.stdout}\n${result.stderr}`,
    );
  }
  cachedServerBinary = binaryPath;
  process.once("exit", () => {
    try {
      fs.rmSync(binaryPath, { force: true });
    } catch {
      // best-effort cleanup
    }
  });
  return binaryPath;
}

export interface RunningApi {
  url: string;
  port: number;
  stop: () => Promise<void>;
}

export async function startLefitApi(options: {
  port: number;
  corsOrigins: string[];
}): Promise<RunningApi> {
  const binary = buildLefitServerBinary();
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "lefit-e2e-obj-"));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(options.port),
    STORE: process.env.TEST_MONGO_URI ? "mongodb" : "memory",
    ...(process.env.TEST_MONGO_URI
      ? {
          MONGO_URI: process.env.TEST_MONGO_URI,
          MONGO_DATABASE: `e2e_ui_${Date.now()}`,
        }
      : {}),
    LOCAL_STORAGE_DIR: storageDir,
    DEVELOPMENT_AUTH_CODE: "123456",
    ACCESS_SIGNING_SECRET: "local-e2e-signing-secret-at-least-32-bytes",
    ADMIN_EMAIL: "admin@example.test",
    ADMIN_PASSWORD: "operations-password",
    ADMIN_ROLES: "operations_admin",
    CORS_ORIGINS: options.corsOrigins.join(","),
  };

  const child = spawn(binary, [], { env, stdio: ["ignore", "pipe", "pipe"] });
  let logs = "";
  child.stdout?.on("data", (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on("data", (chunk) => {
    logs += chunk.toString();
  });

  const url = `http://127.0.0.1:${options.port}`;
  try {
    await waitForHealth(`${url}/health`, child, () => logs);
  } catch (error) {
    await stopProcess(child);
    fs.rmSync(storageDir, { recursive: true, force: true });
    throw error;
  }

  return {
    url,
    port: options.port,
    async stop() {
      await stopProcess(child);
      fs.rmSync(storageDir, { recursive: true, force: true });
    },
  };
}

export interface RunningStaticServer {
  url: string;
  stop: () => Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

export async function startWebDistServer(
  port: number,
): Promise<RunningStaticServer> {
  const distDir = path.join(REPO_ROOT, "apps", "web", "dist");
  if (!fs.existsSync(path.join(distDir, "index.html"))) {
    throw new Error(
      `Missing ${path.join(distDir, "index.html")}. Run "pnpm --filter @app/web build" first.`,
    );
  }

  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const target = pathname === "/" ? "/index.html" : pathname;
    const candidate = path.resolve(distDir, `.${target}`);
    const relative = path.relative(distDir, candidate);
    const isInsideDist =
      relative !== "" &&
      !relative.startsWith("..") &&
      !path.isAbsolute(relative);
    const filePath =
      isInsideDist && fs.existsSync(candidate)
        ? candidate
        : path.join(distDir, "index.html");
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "content-type": MIME_TYPES[ext] ?? "application/octet-stream",
    });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });

  return {
    url: `http://127.0.0.1:${port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

async function waitForHealth(
  healthUrl: string,
  child: ChildProcess,
  getLogs: () => string,
) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `lefit-server exited early (code ${child.exitCode}):\n${getLogs()}`,
      );
    }
    try {
      const response = await fetch(healthUrl);
      if (response.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${healthUrl}:\n${getLogs()}`);
}

async function stopProcess(child: ChildProcess) {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // already dead
      }
      resolve();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
