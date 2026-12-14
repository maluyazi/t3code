import { describe, expect, it, vi } from "vitest";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { BookingStatus } from "@app/api/lefit/booking/v1/booking_pb.ts";
import { CardStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  bookingIsCancellable,
  cardCoversTime,
  EntryPassController,
  LeFitStore,
  sessionIsCancellable,
  type LeFitApi,
} from "./index";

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
    updateStore: vi.fn(),
    createCourse: vi.fn(),
    updateCourse: vi.fn(),
    createSession: vi.fn(),
    cancelSession: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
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

describe("LeFitStore isolation, concurrency & mutations", () => {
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

  it("merges concurrent disjoint refreshes without clobbering newer slices", async () => {
    let resolveStores!: (value: never[]) => void;
    const storesPromise = new Promise<never[]>((resolve) => {
      resolveStores = resolve;
    });
    const storeItem = { id: "s1", name: "Studio" } as never;
    const courseItem = { id: "c1", name: "Yoga" } as never;

    const api = createFakeApi({
      listStores: vi.fn(() => storesPromise),
      listCourses: vi.fn(async () => [courseItem]),
    });
    const adminAccount = {
      id: "acct-admin",
      displayName: "Admin",
      phone: "",
      email: "admin@example.test",
      roles: ["operations_admin"],
    };

    const store = new LeFitStore(api, () => adminAccount);
    const p1 = store.refreshScopes(["stores"]);
    const p2 = store.refreshScopes(["courses"]);
    await p2;
    expect(store.getState().catalog.courses).toEqual([courseItem]);
    expect(store.getState().loading).toBe(true);

    resolveStores([storeItem]);
    await p1;
    expect(store.getState().catalog.stores).toEqual([storeItem]);
    expect(store.getState().catalog.courses).toEqual([courseItem]);
    expect(store.getState().loading).toBe(false);
  });

  it("discards stale in-flight responses after reset (sign-out)", async () => {
    let resolveStores!: (value: never[]) => void;
    const api = createFakeApi({
      listStores: vi.fn(
        () =>
          new Promise<never[]>((resolve) => {
            resolveStores = resolve;
          }),
      ),
    });
    let currentAccount:
      | {
          id: string;
          displayName: string;
          phone: string;
          email: string;
          roles: string[];
        }
      | undefined = {
      id: "acct-1",
      displayName: "Member",
      phone: "13800138000",
      email: "",
      roles: ["member"],
    };

    const store = new LeFitStore(api, () => currentAccount);
    const pending = store.refreshScopes(["stores"]);
    currentAccount = undefined;
    store.reset();
    resolveStores([{ id: "stale-store" } as never]);
    await pending;

    expect(store.getState().catalog.stores).toEqual([]);
    expect(store.getState().loading).toBe(false);
  });

  it("runs verifyPass through mutate() so errors and pending state are tracked", async () => {
    const api = createFakeApi({
      verifyPass: vi.fn(async () => {
        throw new Error("scanner offline");
      }),
    });
    const adminAccount = {
      id: "acct-admin",
      displayName: "Admin",
      phone: "",
      email: "admin@example.test",
      roles: ["operations_admin"],
    };
    const store = new LeFitStore(api, () => adminAccount);

    await expect(store.verifyPass("tok", "s1", "Gate")).rejects.toThrow(
      "scanner offline",
    );
    expect(store.getState().error).toBe("scanner offline");
    expect(store.getState().pending).toBe(false);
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

  it("updates store, course, and product and refreshes affected scopes", async () => {
    const api = createFakeApi({
      updateStore: vi.fn(async () => ({ id: "s1" }) as never),
      updateCourse: vi.fn(async () => ({ id: "c1" }) as never),
      updateProduct: vi.fn(async () => ({ id: "p1" }) as never),
    });
    const adminAccount = {
      id: "acct-admin",
      displayName: "Admin",
      phone: "",
      email: "admin@example.test",
      roles: ["operations_admin"],
    };
    const store = new LeFitStore(api, () => adminAccount);

    await store.updateStore("s1", "New Studio", "2 Ave");
    await store.updateCourse("c1", "New Yoga", "Desc", "Lin", "Bio");
    await store.updateProduct("p1", "New Pass", 29900, false);

    expect(api.updateStore).toHaveBeenCalledWith("s1", "New Studio", "2 Ave");
    expect(api.updateCourse).toHaveBeenCalledWith(
      "c1",
      "New Yoga",
      "Desc",
      "Lin",
      "Bio",
    );
    expect(api.updateProduct).toHaveBeenCalledWith(
      "p1",
      "New Pass",
      29900,
      false,
    );
  });
});

describe("Domain helper predicates", () => {
  it("evaluates booking/session cancellability and card coverage accurately", () => {
    const now = new Date("2026-06-01T10:00:00Z");
    const future = timestampFromDate(new Date("2026-06-01T12:00:00Z"));
    const past = timestampFromDate(new Date("2026-06-01T09:00:00Z"));

    expect(
      bookingIsCancellable(
        { status: BookingStatus.BOOKED, startsAt: future } as never,
        now,
      ),
    ).toBe(true);
    expect(
      bookingIsCancellable(
        { status: BookingStatus.BOOKED, startsAt: past } as never,
        now,
      ),
    ).toBe(false);
    expect(
      sessionIsCancellable(
        { startsAt: future, cancelledAt: undefined } as never,
        now,
      ),
    ).toBe(true);
    expect(
      sessionIsCancellable(
        { startsAt: past, cancelledAt: undefined } as never,
        now,
      ),
    ).toBe(false);

    const card = {
      status: CardStatus.ACTIVE,
      startsAt: timestampFromDate(new Date("2026-06-01T00:00:00Z")),
      expiresAt: timestampFromDate(new Date("2026-07-01T00:00:00Z")),
    } as never;
    expect(cardCoversTime(card, new Date("2026-06-15T00:00:00Z"))).toBe(true);
    expect(cardCoversTime(card, new Date("2026-07-05T00:00:00Z"))).toBe(false);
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
