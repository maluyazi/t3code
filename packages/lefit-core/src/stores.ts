import { errorMessage, type Account } from "@app/core";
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

export type LeFitPageId =
  | "discover"
  | "bookings"
  | "membership"
  | "entryPass"
  | "operations"
  | "orders"
  | "accessScanner";

const pageScopes: Record<LeFitPageId, readonly RefreshScope[]> = {
  discover: ["stores", "sessions", "products", "myCards"],
  bookings: ["myBookings"],
  membership: ["products", "myCards", "myOrders"],
  entryPass: ["myCards"],
  operations: ["stores", "courses", "sessions", "products"],
  orders: ["adminOrders"],
  accessScanner: ["stores", "accessRecords"],
};

function isLeFitPageId(pageId: string): pageId is LeFitPageId {
  return Object.prototype.hasOwnProperty.call(pageScopes, pageId);
}

let requestSequence = 0;
export function requestKey(prefix: string) {
  const random =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${++requestSequence}`;
  return `${prefix}-${random}`;
}

export class LeFitStore {
  private state: LeFitState = emptyState;
  private readonly listeners = new Set<() => void>();
  private epoch = 0;
  private activeAccountId: string | undefined;
  private inFlightLoads = 0;
  private inFlightMutations = 0;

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
    this.epoch++;
    this.activeAccountId = undefined;
    this.inFlightLoads = 0;
    this.inFlightMutations = 0;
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
    if (!isLeFitPageId(pageId)) return;
    await this.refreshScopes(pageScopes[pageId]);
  }

  async refreshScopes(scopes: readonly RefreshScope[]) {
    const account = this.getAccount();
    if (!account) {
      this.reset();
      return;
    }
    if (this.activeAccountId && this.activeAccountId !== account.id) {
      this.reset();
    }
    this.activeAccountId = account.id;
    const epoch = this.epoch;
    const isMember = account.roles.includes("member");
    const isAdmin = account.roles.includes("operations_admin");
    const unique = Array.from(new Set(scopes));
    if (unique.length === 0) return;

    this.inFlightLoads++;
    this.patch({ loading: true, error: "" });
    try {
      const catalogPatch: Partial<CatalogSlice> = {};
      const memberPatch: Partial<MemberSlice> = {};
      const adminPatch: Partial<AdminSlice> = {};

      await Promise.all(
        unique.map(async (scope) => {
          switch (scope) {
            case "stores":
              catalogPatch.stores = await this.api.listStores();
              break;
            case "courses":
              catalogPatch.courses = await this.api.listCourses();
              break;
            case "sessions":
              catalogPatch.sessions = await this.api.listSessions();
              break;
            case "products":
              catalogPatch.products = await this.api.listProducts();
              break;
            case "myBookings":
              if (isMember)
                memberPatch.bookings = await this.api.listMyBookings();
              break;
            case "myOrders":
              if (isMember) memberPatch.orders = await this.api.listMyOrders();
              break;
            case "myCards":
              if (isMember) memberPatch.cards = await this.api.listMyCards();
              break;
            case "adminOrders":
              if (isAdmin) adminPatch.orders = await this.api.listOrders();
              break;
            case "accessRecords":
              if (isAdmin) adminPatch.records = await this.api.listRecords();
              break;
          }
        }),
      );

      if (epoch !== this.epoch) return;
      this.patch({
        catalog: { ...this.state.catalog, ...catalogPatch },
        member: { ...this.state.member, ...memberPatch },
        admin: { ...this.state.admin, ...adminPatch },
      });
    } catch (error) {
      if (epoch === this.epoch) {
        this.patch({ error: displayError(error) });
      }
      throw error;
    } finally {
      if (epoch === this.epoch) {
        this.inFlightLoads = Math.max(0, this.inFlightLoads - 1);
        this.patch({ loading: this.inFlightLoads > 0 });
      }
    }
  }

  private async mutate<T>(
    operation: () => Promise<T>,
    afterScopes: readonly RefreshScope[],
  ): Promise<T> {
    const epoch = this.epoch;
    this.inFlightMutations++;
    this.patch({ pending: true, error: "" });
    try {
      const result = await operation();
      if (epoch === this.epoch && afterScopes.length > 0) {
        await this.refreshScopes(afterScopes);
      }
      return result;
    } catch (error) {
      if (epoch === this.epoch) {
        this.patch({ error: displayError(error) });
      }
      throw error;
    } finally {
      if (epoch === this.epoch) {
        this.inFlightMutations = Math.max(0, this.inFlightMutations - 1);
        this.patch({ pending: this.inFlightMutations > 0 });
      }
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
  updateStore(id: string, name: string, address: string) {
    return this.mutate(
      () => this.api.updateStore(id, name, address),
      ["stores", "sessions", "products", "myCards", "myBookings"],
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
  updateCourse(
    id: string,
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
  ) {
    return this.mutate(
      () => this.api.updateCourse(id, name, description, coachName, coachBio),
      ["courses", "sessions", "myBookings"],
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
  updateProduct(id: string, name: string, priceCents: number, active: boolean) {
    return this.mutate(
      () => this.api.updateProduct(id, name, priceCents, active),
      ["products"],
    );
  }
  purchase(
    productId: string,
    outcome: "succeeded" | "failed" = "succeeded",
  ): Promise<MembershipOrder> {
    return this.mutate(async () => {
      const order = await this.api.createOrder(productId, requestKey("order"));
      await this.api.initiatePayment(order.id, requestKey("init-pay"));
      return this.api.simulateMockPayment(
        order.id,
        outcome,
        requestKey("mock-pay"),
      );
    }, ["myOrders", "myCards"]);
  }
  payPendingOrder(
    orderId: string,
    outcome: "succeeded" | "failed" = "succeeded",
  ): Promise<MembershipOrder> {
    return this.mutate(async () => {
      await this.api.initiatePayment(orderId, requestKey("init-pay"));
      return this.api.simulateMockPayment(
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
  verifyPass(
    token: string,
    storeId: string,
    deviceName: string,
  ): Promise<VerifyPassResponse> {
    return this.mutate(
      () => this.api.verifyPass(token, storeId, deviceName),
      ["accessRecords"],
    );
  }
  createPass(storeId: string) {
    return this.api.createPass(storeId);
  }
}

export const displayError = errorMessage;
