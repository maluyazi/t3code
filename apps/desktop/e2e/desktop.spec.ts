import { _electron as electron, expect, test } from "@playwright/test";

test("Windows desktop signs in and restores its securely stored session", async ({}, testInfo) => {
  const application = await electron.launch({
    args: ["."],
    env: {
      ...process.env,
      WEB_URL: "http://127.0.0.1:5173",
      APP_USER_DATA_DIR: testInfo.outputPath("isolated-user-data"),
    },
  });
  try {
    const page = await application.firstWindow();
    await page.getByRole("button", { name: "密码", exact: true }).click();
    await page.getByLabel("账号").fill("admin@example.test");
    await page.getByLabel("密码", { exact: true }).fill("operations-password");
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "运营管理", level: 1 }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "运营管理", level: 1 }),
    ).toBeVisible();
    await expect(page.locator(".account-card strong")).toHaveText("Operations");
  } finally {
    await application.close();
  }
});
