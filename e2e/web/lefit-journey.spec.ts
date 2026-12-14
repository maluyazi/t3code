import { expect, test } from "@playwright/test";
import {
  startLefitApi,
  startWebDistServer,
  type RunningApi,
  type RunningStaticServer,
} from "../helpers/server";

const WEB_PORT = 14173;
const API_PORT = 8080;

let api: RunningApi;
let web: RunningStaticServer;

test.beforeAll(async () => {
  api = await startLefitApi({
    port: API_PORT,
    corsOrigins: [
      `http://127.0.0.1:${WEB_PORT}`,
      `http://localhost:${WEB_PORT}`,
      "app://local",
    ],
  });
  web = await startWebDistServer(WEB_PORT);
});

test.afterAll(async () => {
  await web?.stop();
  await api?.stop();
});

test("full Pace Fitness web journey: catalog -> purchase -> booking -> QR access -> replay block -> refund cascade", async ({
  browser,
}) => {
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();

  // 1. Admin signs in
  await admin.goto(web.url);
  await admin.getByRole("button", { name: "密码", exact: true }).click();
  await admin.getByLabel("账号").fill("admin@example.test");
  await admin.getByLabel("密码", { exact: true }).fill("operations-password");
  await admin.getByRole("button", { name: "登录", exact: true }).click();
  await expect(
    admin.getByRole("heading", { name: "运营管理", level: 1 }),
  ).toBeVisible();

  // 2. Admin creates Store, Course, Class Session, and 30-day Membership Product
  const storeForm = admin
    .locator("form")
    .filter({ has: admin.getByRole("heading", { name: "新建门店" }) });
  await storeForm.getByLabel("门店名称").fill("E2E 河畔店");
  await storeForm.getByLabel("文字地址").fill("滨江大道 88 号");
  await storeForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(
    storeForm.getByRole("button", { name: "创建", exact: true }),
  ).toBeEnabled();

  const courseForm = admin
    .locator("form")
    .filter({ has: admin.getByRole("heading", { name: "新建课程" }) });
  await courseForm.getByLabel("课程名称").fill("E2E 力量瑜伽");
  await courseForm.getByLabel("课程介绍").fill("核心稳定性与拉伸训练");
  await courseForm.getByLabel("教练姓名").fill("林教练");
  await courseForm.getByLabel("教练介绍").fill("8 年团课教学经验");
  await courseForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(
    courseForm.getByRole("button", { name: "创建", exact: true }),
  ).toBeEnabled();

  const sessionForm = admin
    .locator("form")
    .filter({ has: admin.getByRole("heading", { name: "新建场次" }) });
  await expect(sessionForm.getByLabel("选择门店")).toContainText("E2E 河畔店");
  await expect(sessionForm.getByLabel("课程名称")).toContainText(
    "E2E 力量瑜伽",
  );
  await sessionForm.getByLabel("容量").fill("8");
  await sessionForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(
    sessionForm.getByRole("button", { name: "创建", exact: true }),
  ).toBeEnabled();

  const productForm = admin
    .locator("form")
    .filter({ has: admin.getByRole("heading", { name: "新建会员卡商品" }) });
  await productForm.getByLabel("商品名称").fill("E2E 30 天会员卡");
  await productForm.getByLabel("价格（元）").fill("199");
  await productForm.getByRole("button", { name: "创建", exact: true }).click();
  await expect(
    productForm.getByRole("button", { name: "创建", exact: true }),
  ).toBeEnabled();

  // Verify inline Store edit syncs denormalized store name to future sessions & products
  const storesSection = admin
    .locator("section")
    .filter({ has: admin.getByRole("heading", { name: "门店列表" }) });
  const storeRow = storesSection
    .locator(".data-row")
    .filter({ hasText: "E2E 河畔店" });
  await storeRow.getByRole("button", { name: "编辑", exact: true }).click();
  const editStoreForm = storesSection.locator("form");
  await editStoreForm.getByLabel("门店名称").fill("E2E 河畔旗舰店");
  await editStoreForm
    .getByRole("button", { name: "保存", exact: true })
    .click();
  await expect(
    admin
      .locator("section")
      .filter({ has: admin.getByRole("heading", { name: "场次列表" }) }),
  ).toContainText("E2E 河畔旗舰店");

  // 3. Member signs in, buys membership, books class, generates rotating QR pass
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  await member.goto(web.url);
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
  // Simulate a failed payment first -> creates a pending order -> member cancels it
  await product.getByRole("button", { name: "模拟失败", exact: true }).click();
  const pendingOrderRow = member
    .locator(".data-row")
    .filter({ hasText: "待支付" });
  await expect(pendingOrderRow).toBeVisible();
  await pendingOrderRow
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await expect(
    member.locator(".data-row").filter({ hasText: "已取消" }),
  ).toBeVisible();

  await product
    .getByRole("button", { name: "支付 · ¥199.00", exact: true })
    .click();
  await expect(
    member.locator(".membership-card").filter({ hasText: "E2E 河畔旗舰店" }),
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

  // 4. Admin verifies dynamic entry pass once (allowed), then replays same token (denied)
  await admin.getByRole("button", { name: "扫码验证", exact: true }).click();
  const scanner = admin
    .locator("form")
    .filter({ has: admin.getByLabel("当前进店码") });
  await scanner.getByLabel("当前进店码").fill(token);
  await scanner.getByRole("button", { name: "验证", exact: true }).click();
  await expect(admin.getByRole("status")).toContainText("允许进店");

  await scanner.getByLabel("当前进店码").fill(token);
  await scanner.getByRole("button", { name: "验证", exact: true }).click();
  await expect(admin.getByRole("status")).toContainText("进店码已使用");

  // 5. Admin issues full refund -> membership revoked & upcoming booking cancelled
  admin.on("dialog", (dialog) => dialog.accept());
  await admin.getByRole("button", { name: "订单管理", exact: true }).click();
  const paidOrderRow = admin
    .locator("tr")
    .filter({ hasText: "E2E 30 天会员卡" })
    .filter({ hasText: "已支付" });
  await paidOrderRow
    .getByRole("button", { name: "全额退款", exact: true })
    .click();
  await expect(
    admin
      .locator("tr")
      .filter({ hasText: "E2E 30 天会员卡" })
      .filter({ hasText: "已退款" }),
  ).toContainText("倒欠天数");

  await member.getByRole("button", { name: "会员卡", exact: true }).click();
  await expect(
    member.locator(".membership-card").filter({ hasText: "E2E 河畔旗舰店" }),
  ).toContainText("已退款");

  await member.getByRole("button", { name: "我的预约", exact: true }).click();
  await expect(
    member.locator(".data-row").filter({ hasText: "E2E 力量瑜伽" }),
  ).toContainText("会员卡退款");

  await memberContext.close();
  await adminContext.close();
});

test("invalid credentials display an accessible error alert", async ({
  page,
}) => {
  await page.goto(web.url);
  await page.getByLabel("手机号").fill("13800138000");
  await page.getByLabel("验证码").fill("000000");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "invalid phone number or verification code",
  );
});
