import { describe, expect, it } from "vitest";
import {
  InAppNotifications,
  MemorySecureStorage,
  UnsupportedNotificationProvider,
} from "./index";

describe("platform contracts", () => {
  it("stores and removes secrets", async () => {
    const storage = new MemorySecureStorage();
    await storage.set("session", "secret");
    expect(await storage.get("session")).toBe("secret");
    await storage.delete("session");
    expect(await storage.get("session")).toBeUndefined();
  });

  it("delivers and tracks in-app notifications", async () => {
    const provider = new InAppNotifications();
    let title = "";
    let changes = 0;
    provider.subscribe((notice) => {
      title = notice.title;
    });
    provider.subscribeChanges(() => {
      changes += 1;
    });
    await provider.send("account", "Saved", "Your profile was saved.");
    expect(title).toBe("Saved");
    expect(provider.snapshot).toHaveLength(1);
    expect(provider.snapshot[0]?.read).toBe(false);
    provider.markAllRead();
    expect(provider.snapshot[0]?.read).toBe(true);
    expect(changes).toBe(2);
  });

  it("explicitly reports unconfigured external notification providers", async () => {
    const sms = new UnsupportedNotificationProvider("marketing-sms");
    expect(sms.configured).toBe(false);
    await expect(sms.send("account", "Hi", "Body")).rejects.toThrow(
      'Notification provider "marketing-sms" is not configured.',
    );
  });
});
