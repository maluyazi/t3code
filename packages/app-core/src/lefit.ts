import { ConnectError } from "@connectrpc/connect";
import type { Account } from "./auth";
import type { RemoteLeFitApi } from "./remote-lefit";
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

export interface LeFitState {
  loading: boolean;
  pending: boolean;
  error: string;
  stores: readonly Store[];
  courses: readonly Course[];
  sessions: readonly ClassSession[];
  products: readonly MembershipProduct[];
  bookings: readonly Booking[];
  orders: readonly MembershipOrder[];
  cards: readonly MembershipCard[];
  records: readonly AccessRecord[];
}

const emptyState: LeFitState = {
  loading: false,
  pending: false,
  error: "",
  stores: [],
  courses: [],
  sessions: [],
  products: [],
  bookings: [],
  orders: [],
  cards: [],
  records: [],
};

let requestSequence = 0;
export function requestKey(prefix: string) {
  const random =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${++requestSequence}`;
  return `${prefix}-${random}`;
}

export class LeFitController {
  private state = emptyState;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly api: RemoteLeFitApi,
    private readonly getAccount: () => Account | undefined,
  ) {}

  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private set(state: Partial<LeFitState>) {
    this.state = { ...this.state, ...state };
    this.listeners.forEach((listener) => listener());
  }

  async refresh() {
    const account = this.getAccount();
    if (!account) {
      this.set(emptyState);
      return;
    }
    this.set({ loading: true, error: "" });
    try {
      const [stores, courses, sessions, products] = await Promise.all([
        this.api.listStores(),
        this.api.listCourses(),
        this.api.listSessions(),
        this.api.listProducts(),
      ]);
      const update: Partial<LeFitState> = {
        stores: stores.stores,
        courses: courses.courses,
        sessions: sessions.sessions,
        products: products.products,
      };
      if (account.roles.includes("member")) {
        const [bookings, orders, cards] = await Promise.all([
          this.api.listMyBookings(),
          this.api.listMyOrders(),
          this.api.listMyCards(),
        ]);
        update.bookings = bookings.bookings;
        update.orders = orders.orders;
        update.cards = cards.cards;
        update.records = [];
      }
      if (account.roles.includes("operations_admin")) {
        const [orders, records] = await Promise.all([
          this.api.listOrders(),
          this.api.listRecords(),
        ]);
        update.orders = orders.orders;
        update.records = records.records;
        if (!account.roles.includes("member")) {
          update.bookings = [];
          update.cards = [];
        }
      }
      this.set(update);
    } catch (error) {
      this.set({ error: displayError(error) });
      throw error;
    } finally {
      this.set({ loading: false });
    }
  }

  async perform(operation: () => Promise<unknown>) {
    this.set({ pending: true, error: "" });
    try {
      await operation();
      await this.refresh();
    } catch (error) {
      this.set({ error: displayError(error) });
      throw error;
    } finally {
      this.set({ pending: false });
    }
  }

  book(sessionId: string) {
    return this.perform(() =>
      this.api.createBooking(sessionId, requestKey("booking")),
    );
  }
  createStore(name: string, address: string) {
    return this.perform(() => this.api.createStore(name, address));
  }
  createCourse(
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
  ) {
    return this.perform(() =>
      this.api.createCourse(name, description, coachName, coachBio),
    );
  }
  createSession(
    courseId: string,
    storeId: string,
    startsAt: Date,
    endsAt: Date,
    capacity: number,
  ) {
    return this.perform(() =>
      this.api.createSession(courseId, storeId, startsAt, endsAt, capacity),
    );
  }
  cancelSession(id: string) {
    return this.perform(() => this.api.cancelSession(id));
  }
  createProduct(storeId: string, name: string, priceCents: number) {
    return this.perform(() =>
      this.api.createProduct(storeId, name, priceCents),
    );
  }
  pay(orderId: string, outcome: "success" | "failed" = "success") {
    return this.perform(() =>
      this.api.payOrder(orderId, outcome, requestKey("payment")),
    );
  }
  cancelOrder(orderId: string) {
    return this.perform(() => this.api.cancelOrder(orderId));
  }
  cancelBooking(bookingId: string) {
    return this.perform(() => this.api.cancelBooking(bookingId));
  }
  async purchase(productId: string, outcome: "success" | "failed" = "success") {
    return this.perform(async () => {
      const order = await this.api.createOrder(productId, requestKey("order"));
      await this.api.payOrder(order.id, outcome, requestKey("payment"));
    });
  }
  refund(orderId: string) {
    return this.perform(() => this.api.refundOrder(orderId));
  }
  verifyPass(
    token: string,
    storeId: string,
    deviceName: string,
  ): Promise<VerifyPassResponse> {
    return this.api.verifyPass(token, storeId, deviceName);
  }
  createPass(storeId: string) {
    return this.api.createPass(storeId);
  }
}

export function displayError(error: unknown) {
  if (error instanceof ConnectError) return error.rawMessage;
  return error instanceof Error ? error.message : "Unexpected error";
}
