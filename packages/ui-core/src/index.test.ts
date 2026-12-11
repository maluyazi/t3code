import { describe, expect, it } from "vitest";
import {
  baseMessages,
  createTranslator,
  extendMessages,
  translate,
} from "./index";

describe("translations", () => {
  it("has complete built-in locales", () => {
    expect(translate("zh-CN", "signIn")).toBe("登录");
    expect(translate("en-US", "signIn")).toBe("Sign in");
  });

  it("composes domain dictionaries without mutating base messages", () => {
    const domain = extendMessages(baseMessages, {
      "zh-CN": { appName: "示例业务", booking: "预约" },
      "en-US": { appName: "Sample App", booking: "Booking" },
    });
    const t = createTranslator(domain);
    expect(t("zh-CN", "appName")).toBe("示例业务");
    expect(t("zh-CN", "booking")).toBe("预约");
    expect(t("zh-CN", "signIn")).toBe("登录");
    expect(translate("zh-CN", "appName")).toBe("应用基础框架");
  });
});
