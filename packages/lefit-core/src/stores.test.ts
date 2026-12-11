import { describe, expect, it, vi } from "vitest";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { EntryPassController, LeFitStore, type LeFitApi } from "./index";

function createFakeApi(overrides: Partial<LeFitApi> = {}): LeFitApi {
  return {
    listStores: vi.fn(async () => []),
    listCourses: vi.fn(async () => []),
    listSessions: vi.fn(async () => []),
    listProducts: vi.fn(async () => []),
    listMyBookings: vi.fn(async () => []),
    listMyOrders: vi.fn(async () => []),
    listMyCards: vi.fn(async () => []),
    listOrders: vi.fn(async () => []),
    listRecords: vi.fn(async () => []),
    createStore: vi.fn(),
    createCourse: vi.fn(),
    createSession: vi.fn(),
    cancelSession: vi.fn(),
    createProduct: vi.fn(),
    createBooking: vi.fn(),
    cancelBooking: vi.fn(),
    createOrder: vi.fn(),
    initiatePayment: vi.fn(),
    simulateMockPayment: vi.fn(),
    cancelOrder: vi.fn(),
    refundOrder: vi.fn(),
    createPass: vi.fn(),
    verifyPass: vi.fn(),
    ...overrides,
  } as LeFitApi;
}

describe("LeFitStore isolation & on-demand loading", () => {
  it("keeps member.orders and admin.orders isolated for dual-role accounts", async () => {
    const myOrder = { id: "my-order-1" } as never;
    const allOrder1 = { id: "my-order-1" } as never;
    const allOrder2 = { id: "other-member-order-2" } as never;

    const api = createFakeApi({
      listMyOrders: vi.fn(async () => [myOrder]),
      listOrders: vi.fn(async () => [allOrder1, allOrder2]),
    });

    const dualRoleAccount = {
      id: "acct-dual",
      displayName: "Dual User",
      phone: "13800138000",
      email: "dual@example.test",
      roles: ["member", "operations_admin"],
    };

    const store = new LeFitStore(api, () => dualRoleAccount);
    await store.refreshForPage("membership");
    await store.refreshForPage("orders");

    expect(store.getState().member.orders).toEqual([myOrder]);
    expect(store.getState().admin.orders).toEqual([allOrder1, allOrder2]);
  });

  it("fetches only page-required scopes instead of hammering every RPC", async () => {
    const api = createFakeApi();
    const memberAccount = {
      id: "acct-member",
      displayName: "Member",
      phone: "13800138000",
      email: "",
      roles: ["member"],
    };

    const store = new LeFitStore(api, () => memberAccount);
    await store.refreshForPage("bookings");

    expect(api.listMyBookings).toHaveBeenCalledTimes(1);
    expect(api.listStores).not.toHaveBeenCalled();
    expect(api.listOrders).not.toHaveBeenCalled();
    expect(api.listRecords).not.toHaveBeenCalled();
  });
});

describe("EntryPassController", () => {
  it("rotates dynamic entry passes on schedule and stops cleanly", async () => {
    vi.useFakeTimers();
    try {
      let count = 0;
      const api = {
        createPass: vi.fn(async (storeId: string) => ({
          token: `tok-${++count}-${storeId}`,
          storeId,
          expiresAt: timestampFromDate(new Date("2026-06-01T10:01:00Z")),
        })),
      };
      const controller = new EntryPassController(api as never, 45_000);
      controller.start("store-1");
      await vi.advanceTimersByTimeAsync(0);
      expect(controller.getState().token).toBe("tok-1-store-1");

      await vi.advanceTimersByTimeAsync(45_000);
      expect(controller.getState().token).toBe("tok-2-store-1");

      controller.stop();
      await vi.advanceTimersByTimeAsync(90_000);
      expect(api.createPass).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
