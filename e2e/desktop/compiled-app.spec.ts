import fs from "node:fs";
import path from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { REPO_ROOT, startLefitApi, type RunningApi } from "../helpers/server";

const DESKTOP_API_PORT = 18081;

function resolveCompiledDesktopExecutable(): string {
  if (
    process.env.DESKTOP_EXECUTABLE &&
    fs.existsSync(process.env.DESKTOP_EXECUTABLE)
  ) {
    return process.env.DESKTOP_EXECUTABLE;
  }
  const distRoot = path.join(REPO_ROOT, "apps", "desktop", "dist");
  const candidates =
    process.platform === "win32"
      ? [path.join(distRoot, "win-unpacked", "Pace Fitness.exe")]
      : process.platform === "darwin"
        ? [
            path.join(
              distRoot,
              "mac-arm64",
              "Pace Fitness.app",
              "Contents",
              "MacOS",
              "Pace Fitness",
            ),
            path.join(
              distRoot,
              "mac",
              "Pace Fitness.app",
              "Contents",
              "MacOS",
              "Pace Fitness",
            ),
          ]
        : [path.join(distRoot, "linux-unpacked", "pace-fitness")];

  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      `Compiled desktop executable not found (checked: ${candidates.join(", ")}). Run "pnpm --filter @app/desktop run build:dir" first.`,
    );
  }
  return found;
}

let api: RunningApi;

test.beforeAll(async () => {
  api = await startLefitApi({
    port: DESKTOP_API_PORT,
    corsOrigins: ["app://local"],
  });
});

test.afterAll(async () => {
  await api?.stop();
});

test("compiled desktop app serves bundled app://local UI, talks to Go API via CORS, and persists safeStorage session across reload", async ({}, testInfo) => {
  const executablePath = resolveCompiledDesktopExecutable();
  const userDataDir = testInfo.outputPath("desktop-user-data");
  const app = await electron.launch({
    executablePath,
    env: {
      ...process.env,
      APP_API_URL: api.url,
      APP_USER_DATA_DIR: userDataDir,
    },
  });

  try {
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");

    // 1. Confirm the compiled binary loads bundled assets over custom app://local protocol (NOT file:// or dev server)
    expect(page.url()).toMatch(/^app:\/\/local\//);

    // 2. Sign in as Operations Admin over app://local -> Go API CORS
    await page.getByRole("button", { name: "密码", exact: true }).click();
    await page.getByLabel("账号").fill("admin@example.test");
    await page.getByLabel("密码", { exact: true }).fill("operations-password");
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "运营管理", level: 1 }),
    ).toBeVisible();

    // 3. Create a store from the compiled desktop app
    const storeForm = page
      .locator("form")
      .filter({ has: page.getByRole("heading", { name: "新建门店" }) });
    await storeForm.getByLabel("门店名称").fill("Desktop 编译验收店");
    await storeForm.getByLabel("文字地址").fill("科技园 1 号");
    await storeForm.getByRole("button", { name: "创建", exact: true }).click();
    await expect(
      page
        .locator("form")
        .filter({ has: page.getByRole("heading", { name: "新建场次" }) })
        .getByLabel("选择门店"),
    ).toContainText("Desktop 编译验收店");

    // 4. Reload window and verify encrypted safeStorage session restores cleanly + persisted data loads
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "运营管理", level: 1 }),
    ).toBeVisible();
    await expect(page.locator(".account-card strong")).toHaveText("Operations");
    await expect(
      page
        .locator("form")
        .filter({ has: page.getByRole("heading", { name: "新建场次" }) })
        .getByLabel("选择门店"),
    ).toContainText("Desktop 编译验收店");
  } finally {
    await app.close();
  }
});
