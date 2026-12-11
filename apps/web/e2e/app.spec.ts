import { expect, test } from "@playwright/test";

test("member can sign in, edit a profile and change settings", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "欢迎回来" })).toBeVisible();
  await page.getByLabel("手机号").fill("13800138000");
  await page.getByLabel("验证码").fill("123456");
  await page.getByRole("button", { name: "登录", exact: true }).click();

  await expect(page.getByRole("heading", { name: "个人资料", level: 1 })).toBeVisible();
  await page.getByLabel("显示名称").fill("新用户");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("新用户", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "设置" }).click();
  await page.getByLabel("语言").selectOption("en-US");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("invalid credentials show an accessible error", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("手机号").fill("13800138000");
  await page.getByLabel("验证码").fill("000000");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Invalid verification code");
});
