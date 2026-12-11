import { describe, expect, it } from "vitest";
import { InAppNotifications, MemorySecureStorage } from "./index";

describe("platform contracts", () => {
  it("stores and removes secrets", async () => {
    const storage = new MemorySecureStorage();
    await storage.set("session", "secret");
    expect(await storage.get("session")).toBe("secret");
    await storage.delete("session");
    expect(await storage.get("session")).toBeUndefined();
  });

  it("delivers explicit in-app notifications", async () => {
    const provider = new InAppNotifications();
    let title = "";
    provider.subscribe((notice) => {
      title = notice.title;
    });
    await provider.send("account", "Saved", "Your profile was saved.");
    expect(title).toBe("Saved");
  });
});
