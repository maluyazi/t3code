import { ConnectError } from "@connectrpc/connect";
import type { Account } from "@app/core";
import type {
  AccessRecord,
  VerifyPassResponse,
} from "@app/api/lefit/access/v1/access_pb.ts";
import type {
  Booking,
  ClassSession,
  Course,
  Store,
} from "@app/api/lefit/booking/v1/booking_pb.ts";
import type {
  MembershipCard,
  MembershipOrder,
  MembershipProduct,
} from "@app/api/lefit/payment/v1/payment_pb.ts";
import type { LeFitApi } from "./api";

export interface CatalogSlice {
  stores: readonly Store[];
  courses: readonly Course[];
  sessions: readonly ClassSession[];
  products: readonly MembershipProduct[];
}

export interface MemberSlice {
  bookings: readonly Booking[];
  orders: readonly MembershipOrder[];
  cards: readonly MembershipCard[];
}

export interface AdminSlice {
  orders: readonly MembershipOrder[];
  records: readonly AccessRecord[];
}

export interface LeFitState {
  loading: boolean;
  pending: boolean;
  error: string;
  catalog: CatalogSlice;
  member: MemberSlice;
  admin: AdminSlice;
}

const emptyState: LeFitState = {
  loading: false,
  pending: false,
  error: "",
  catalog: { stores: [], courses: [], sessions: [], products: [] },
  member: { bookings: [], orders: [], cards: [] },
  admin: { orders: [], records: [] },
};

export type RefreshScope =
  | "stores"
  | "courses"
  | "sessions"
  | "products"
  | "myBookings"
  | "myOrders"
  | "myCards"
  | "adminOrders"
  | "accessRecords";

const pageScopes: Record<string, readonly RefreshScope[]> = {
  discover: ["stores", "sessions", "products", "myCards"],
  bookings: ["myBookings"],
  membership: ["products", "myCards", "myOrders"],
  entryPass: ["myCards"],
  operations: ["stores", "courses", "sessions", "products"],
  orders: ["adminOrders"],
  accessScanner: ["stores", "accessRecords"],
};

let requestSequence = 0;
export function requestKey(prefix: string) {
  const random =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${++requestSequence}`;
  return `${prefix}-${random}`;
}

export class LeFitStore {
  private state: LeFitState = emptyState;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly api: LeFitApi,
    private readonly getAccount: () => Account | undefined,
  ) {}

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  reset() {
    this.state = emptyState;
    this.emit();
  }

  private emit() {
    this.listeners.forEach((listener) => listener());
  }

  private patch(update: Partial<LeFitState>) {
    this.state = { ...this.state, ...update };
    this.emit();
  }

  async refreshForPage(pageId: string) {
    const scopes = pageScopes[pageId];
    if (!scopes || scopes.length === 0) return;
    await this.refreshScopes(scopes);
  }

  async refreshScopes(scopes: readonly RefreshScope[]) {
    const account = this.getAccount();
    if (!account) {
      this.reset();
      return;
    }
    const isMember = account.roles.includes("member");
    const isAdmin = account.roles.includes("operations_admin");
    const unique = Array.from(new Set(scopes));
    this.patch({ loading: true, error: "" });
    try {
      const nextCatalog = { ...this.state.catalog };
      const nextMember = { ...this.state.member };
      const nextAdmin = { ...this.state.admin };

      await Promise.all(
        unique.map(async (scope) => {
          switch (scope) {
            case "stores":
              nextCatalog.stores = await this.api.listStores();
              break;
            case "courses":
              nextCatalog.courses = await this.api.listCourses();
              break;
            case "sessions":
              nextCatalog.sessions = await this.api.listSessions();
              break;
            case "products":
              nextCatalog.products = await this.api.listProducts();
              break;
            case "myBookings":
              if (isMember)
                nextMember.bookings = await this.api.listMyBookings();
              break;
            case "myOrders":
              if (isMember) nextMember.orders = await this.api.listMyOrders();
              break;
            case "myCards":
              if (isMember) nextMember.cards = await this.api.listMyCards();
              break;
            case "adminOrders":
              if (isAdmin) nextAdmin.orders = await this.api.listOrders();
              break;
            case "accessRecords":
              if (isAdmin) nextAdmin.records = await this.api.listRecords();
              break;
          }
        }),
      );

      this.patch({
        catalog: nextCatalog,
        member: nextMember,
        admin: nextAdmin,
      });
    } catch (error) {
      this.patch({ error: displayError(error) });
      throw error;
    } finally {
      this.patch({ loading: false });
    }
  }

  private async mutate(
    operation: () => Promise<unknown>,
    afterScopes: readonly RefreshScope[],
  ) {
    this.patch({ pending: true, error: "" });
    try {
      await operation();
      if (afterScopes.length > 0) {
        await this.refreshScopes(afterScopes);
      }
    } catch (error) {
      this.patch({ error: displayError(error) });
      throw error;
    } finally {
      this.patch({ pending: false });
    }
  }

  book(sessionId: string) {
    return this.mutate(
      () => this.api.createBooking(sessionId, requestKey("booking")),
      ["sessions", "myBookings"],
    );
  }
  cancelBooking(bookingId: string) {
    return this.mutate(
      () => this.api.cancelBooking(bookingId),
      ["sessions", "myBookings"],
    );
  }
  createStore(name: string, address: string) {
    return this.mutate(
      () => this.api.createStore(name, address, requestKey("store")),
      ["stores"],
    );
  }
  createCourse(
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
  ) {
    return this.mutate(
      () =>
        this.api.createCourse(
          name,
          description,
          coachName,
          coachBio,
          requestKey("course"),
        ),
      ["courses"],
    );
  }
  createSession(
    courseId: string,
    storeId: string,
    startsAt: Date,
    endsAt: Date,
    capacity: number,
  ) {
    return this.mutate(
      () =>
        this.api.createSession(
          courseId,
          storeId,
          startsAt,
          endsAt,
          capacity,
          requestKey("session"),
        ),
      ["sessions"],
    );
  }
  cancelSession(id: string) {
    return this.mutate(
      () => this.api.cancelSession(id),
      ["sessions", "myBookings"],
    );
  }
  createProduct(storeId: string, name: string, priceCents: number) {
    return this.mutate(
      () =>
        this.api.createProduct(
          storeId,
          name,
          priceCents,
          requestKey("product"),
        ),
      ["products"],
    );
  }
  purchase(productId: string, outcome: "succeeded" | "failed" = "succeeded") {
    return this.mutate(async () => {
      const order = await this.api.createOrder(productId, requestKey("order"));
      await this.api.initiatePayment(order.id, requestKey("init-pay"));
      await this.api.simulateMockPayment(
        order.id,
        outcome,
        requestKey("mock-pay"),
      );
    }, ["myOrders", "myCards"]);
  }
  payPendingOrder(
    orderId: string,
    outcome: "succeeded" | "failed" = "succeeded",
  ) {
    return this.mutate(async () => {
      await this.api.initiatePayment(orderId, requestKey("init-pay"));
      await this.api.simulateMockPayment(
        orderId,
        outcome,
        requestKey("mock-pay"),
      );
    }, ["myOrders", "myCards"]);
  }
  cancelOrder(orderId: string) {
    return this.mutate(() => this.api.cancelOrder(orderId), ["myOrders"]);
  }
  refundOrder(orderId: string) {
    return this.mutate(
      () => this.api.refundOrder(orderId, requestKey("refund")),
      ["adminOrders", "myOrders", "myCards", "myBookings", "sessions"],
    );
  }
  async verifyPass(
    token: string,
    storeId: string,
    deviceName: string,
  ): Promise<VerifyPassResponse> {
    const result = await this.api.verifyPass(token, storeId, deviceName);
    await this.refreshScopes(["accessRecords"]);
    return result;
  }
  createPass(storeId: string) {
    return this.api.createPass(storeId);
  }
}

export function displayError(error: unknown) {
  if (error instanceof ConnectError) return error.rawMessage;
  return error instanceof Error ? error.message : "Unexpected error";
}
