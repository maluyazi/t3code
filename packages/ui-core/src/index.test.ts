import { describe, expect, it } from "vitest";
import { translate } from "./index";

describe("translations", () => {
  it("has complete built-in locales", () => {
    expect(translate("zh-CN", "signIn")).toBe("登录");
    expect(translate("en-US", "signIn")).toBe("Sign in");
  });
});
