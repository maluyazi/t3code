import { describe, expect, it } from "vitest";
import { AuthController, MockAuthApi } from "./index";
import { MemorySecureStorage } from "@app/platform";

describe("authentication flow", () => {
  it("signs in, restores the session and updates the profile", async () => {
    const storage = new MemorySecureStorage();
    const api = new MockAuthApi();
    const controller = new AuthController(api, storage);
    await controller.restore();
    expect(controller.getState().status).toBe("anonymous");

    await controller.signInWithPhone("13800138000", "123456");
    expect(controller.getState().session?.account.phone).toBe("13800138000");

    const restored = new AuthController(api, storage);
    await restored.restore();
    expect(restored.getState().status).toBe("authenticated");
    await restored.updateProfile("New Name");
    expect(restored.getState().session?.account.displayName).toBe("New Name");
    await restored.signOut();
    expect(restored.getState().status).toBe("anonymous");
  });

  it("rejects an invalid verification code", async () => {
    const controller = new AuthController(
      new MockAuthApi(),
      new MemorySecureStorage(),
    );
    await expect(
      controller.signInWithPhone("13800138000", "000000"),
    ).rejects.toThrow("Invalid");
    expect(controller.getState().status).toBe("anonymous");
  });
});
