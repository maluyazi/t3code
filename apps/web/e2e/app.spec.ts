import { expect, test, type Page } from "@playwright/test";

async function signInAdmin(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "密码", exact: true }).click();
  await page.getByLabel("账号").fill("admin@example.test");
  await page.getByLabel("密码", { exact: true }).fill("operations-password");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "运营管理", level: 1 }),
  ).toBeVisible();
}

function adminCard(page: Page, heading: string) {
  return page
    .locator(".admin-card")
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) });
}

test("operations and member complete the booking, payment, access and refund journey", async ({
  browser,
}) => {
  const admin = await browser.newPage();
  await signInAdmin(admin);

  const storeForm = adminCard(admin, "新建门店");
  await storeForm.getByLabel("门店名称").fill("E2E 河畔店");
  await storeForm.getByLabel("文字地址").fill("测试路 18 号");
  await storeForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(storeForm.getByLabel("门店名称")).toHaveValue("");

  const courseForm = adminCard(admin, "新建课程");
  await courseForm.getByLabel("课程名称").fill("E2E 力量瑜伽");
  await courseForm.getByLabel("课程介绍").fill("力量与柔韧性训练");
  await courseForm.getByLabel("教练姓名").fill("陈教练");
  await courseForm.getByLabel("教练介绍").fill("认证教练");
  await courseForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(courseForm.getByLabel("课程名称")).toHaveValue("");

  const sessionForm = adminCard(admin, "新建场次");
  await expect(sessionForm.getByLabel("选择门店")).toContainText("E2E 河畔店");
  await expect(
    sessionForm.getByRole("combobox", { name: "课程名称", exact: true }),
  ).toContainText("E2E 力量瑜伽");
  await sessionForm.getByLabel("容量").fill("5");
  await sessionForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(
    admin.locator(".data-row").filter({ hasText: "E2E 力量瑜伽" }),
  ).toBeVisible();

  const productForm = adminCard(admin, "新建会员卡商品");
  await productForm.getByLabel("商品名称").fill("E2E 30 天会员卡");
  await productForm.getByLabel("价格（元）").fill("199");
  await productForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(
    productForm.getByRole("button", { name: "创建", exact: true }),
  ).toBeEnabled();

  const member = await browser.newPage();
  await member.goto("/");
  await member.getByLabel("手机号").fill("13800138000");
  await member.getByLabel("验证码").fill("123456");
  await member.getByRole("button", { name: "登录", exact: true }).click();
  await expect(
    member.getByRole("heading", { name: "发现课程", level: 1 }),
  ).toBeVisible();
  await expect(
    member.locator(".session-card").filter({ hasText: "E2E 力量瑜伽" }),
  ).toBeVisible();

  await member.getByRole("button", { name: "会员卡", exact: true }).click();
  const product = member
    .locator(".product-card")
    .filter({ hasText: "E2E 30 天会员卡" });
  await expect(product).toBeVisible();
  await product
    .getByRole("button", { name: "支付 · ¥199.00", exact: true })
    .click();
  await expect(
    member.locator(".membership-card").filter({ hasText: "E2E 河畔店" }),
  ).toContainText("有效");

  await member.getByRole("button", { name: "发现课程", exact: true }).click();
  const session = member
    .locator(".session-card")
    .filter({ hasText: "E2E 力量瑜伽" });
  await session.getByRole("button", { name: "预约", exact: true }).click();
  await member.getByRole("button", { name: "我的预约", exact: true }).click();
  await expect(
    member.locator(".data-row").filter({ hasText: "E2E 力量瑜伽" }),
  ).toContainText("已预约");

  await member.getByRole("button", { name: "进店码", exact: true }).click();
  const tokenInput = member.getByLabel("当前进店码");
  await expect(
    member.getByRole("img", { name: "Dynamic entry QR code" }),
  ).toBeVisible();
  await expect(tokenInput).not.toHaveValue("");
  const token = await tokenInput.inputValue();

  await admin.getByRole("button", { name: "扫码验证", exact: true }).click();
  const scanner = admin
    .locator("form")
    .filter({ has: admin.getByLabel("当前进店码") });
  await scanner.getByLabel("当前进店码").fill(token);
  await scanner.getByRole("button", { name: "验证", exact: true }).click();
  await expect(admin.getByRole("status")).toContainText("允许进店");
  await scanner.getByLabel("当前进店码").fill(token);
  await scanner.getByRole("button", { name: "验证", exact: true }).click();
  await expect(admin.getByRole("status")).toContainText("already_used");

  admin.on("dialog", (dialog) => dialog.accept());
  await admin.getByRole("button", { name: "订单管理", exact: true }).click();
  const order = admin.locator("tr").filter({ hasText: "E2E 30 天会员卡" });
  await order.getByRole("button", { name: "全额退款", exact: true }).click();
  await expect(order).toContainText("已退款");

  await member.getByRole("button", { name: "会员卡", exact: true }).click();
  await expect(
    member.locator(".membership-card").filter({ hasText: "E2E 河畔店" }),
  ).toContainText("已退款");
  await member.getByRole("button", { name: "我的预约", exact: true }).click();
  await expect(
    member.locator(".data-row").filter({ hasText: "E2E 力量瑜伽" }),
  ).toContainText("membership_refund");
});

test("invalid remote credentials show an accessible error", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("手机号").fill("13800138000");
  await page.getByLabel("验证码").fill("000000");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "invalid phone number or verification code",
  );
});
