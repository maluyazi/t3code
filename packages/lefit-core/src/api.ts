import { createClient } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { createAuthorizedTransport } from "@app/core";
import {
  AccessService,
  type AccessPass,
  type AccessRecord,
  type VerifyPassResponse,
} from "@app/api/lefit/access/v1/access_pb.ts";
import {
  BookingService,
  type Booking,
  type ClassSession,
  type Course,
  type Store,
} from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  PaymentOutcome,
  PaymentService,
  type InitiatePaymentResponse,
  type MembershipCard,
  type MembershipOrder,
  type MembershipProduct,
} from "@app/api/lefit/payment/v1/payment_pb.ts";

export interface LeFitApi {
  listStores(): Promise<readonly Store[]>;
  listCourses(): Promise<readonly Course[]>;
  listSessions(storeId?: string): Promise<readonly ClassSession[]>;
  listProducts(storeId?: string): Promise<readonly MembershipProduct[]>;
  listMyBookings(): Promise<readonly Booking[]>;
  listMyOrders(): Promise<readonly MembershipOrder[]>;
  listMyCards(): Promise<readonly MembershipCard[]>;
  listOrders(): Promise<readonly MembershipOrder[]>;
  listRecords(storeId?: string): Promise<readonly AccessRecord[]>;

  createStore(
    name: string,
    address: string,
    idempotencyKey: string,
  ): Promise<Store>;
  updateStore(id: string, name: string, address: string): Promise<Store>;
  createCourse(
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
    idempotencyKey: string,
  ): Promise<Course>;
  updateCourse(
    id: string,
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
  ): Promise<Course>;
  createSession(
    courseId: string,
    storeId: string,
    startsAt: Date,
    endsAt: Date,
    capacity: number,
    idempotencyKey: string,
  ): Promise<ClassSession>;
  cancelSession(id: string): Promise<ClassSession>;
  createProduct(
    storeId: string,
    name: string,
    priceCents: number,
    idempotencyKey: string,
    durationDays?: number,
  ): Promise<MembershipProduct>;
  updateProduct(
    id: string,
    name: string,
    priceCents: number,
    active: boolean,
  ): Promise<MembershipProduct>;

  createBooking(sessionId: string, idempotencyKey: string): Promise<Booking>;
  cancelBooking(bookingId: string): Promise<Booking>;
  createOrder(
    productId: string,
    idempotencyKey: string,
  ): Promise<MembershipOrder>;
  initiatePayment(
    orderId: string,
    idempotencyKey: string,
  ): Promise<InitiatePaymentResponse>;
  simulateMockPayment(
    orderId: string,
    outcome: "succeeded" | "failed",
    idempotencyKey: string,
  ): Promise<MembershipOrder>;
  cancelOrder(orderId: string): Promise<MembershipOrder>;
  refundOrder(
    orderId: string,
    idempotencyKey: string,
  ): Promise<MembershipOrder>;
  createPass(storeId: string): Promise<AccessPass>;
  verifyPass(
    token: string,
    storeId: string,
    deviceName: string,
  ): Promise<VerifyPassResponse>;
}

export class RemoteLeFitApi implements LeFitApi {
  private readonly booking;
  private readonly payment;
  private readonly access;

  constructor(baseUrl: string, getToken: () => string | undefined) {
    const transport = createAuthorizedTransport(baseUrl, getToken);
    this.booking = createClient(BookingService, transport);
    this.payment = createClient(PaymentService, transport);
    this.access = createClient(AccessService, transport);
  }

  async listStores() {
    return (await this.booking.listStores({ pageSize: 100 })).stores;
  }
  async listCourses() {
    return (await this.booking.listCourses({ pageSize: 100 })).courses;
  }
  async listSessions(storeId = "") {
    return (
      await this.booking.listSessions({
        storeId,
        from: timestampFromDate(new Date(Date.now() - 86_400_000)),
        pageSize: 100,
      })
    ).sessions;
  }
  async listProducts(storeId = "") {
    return (await this.payment.listProducts({ storeId })).products;
  }
  async listMyBookings() {
    return (await this.booking.listMyBookings({ pageSize: 100 })).bookings;
  }
  async listMyOrders() {
    return (await this.payment.listMyOrders({ pageSize: 100 })).orders;
  }
  async listMyCards() {
    return (await this.payment.listMyCards({})).cards;
  }
  async listOrders() {
    return (await this.payment.listOrders({ pageSize: 100 })).orders;
  }
  async listRecords(storeId = "") {
    return (await this.access.listRecords({ storeId, pageSize: 100 })).records;
  }

  async createStore(name: string, address: string, idempotencyKey: string) {
    const res = await this.booking.createStore({
      name,
      address,
      idempotencyKey,
    });
    if (!res.store) throw new Error("Missing store in response.");
    return res.store;
  }
  async updateStore(id: string, name: string, address: string) {
    const res = await this.booking.updateStore({ id, name, address });
    if (!res.store) throw new Error("Missing store in response.");
    return res.store;
  }
  async createCourse(
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
    idempotencyKey: string,
  ) {
    const res = await this.booking.createCourse({
      name,
      description,
      coachName,
      coachBio,
      idempotencyKey,
    });
    if (!res.course) throw new Error("Missing course in response.");
    return res.course;
  }
  async updateCourse(
    id: string,
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
  ) {
    const res = await this.booking.updateCourse({
      id,
      name,
      description,
      coachName,
      coachBio,
    });
    if (!res.course) throw new Error("Missing course in response.");
    return res.course;
  }
  async createSession(
    courseId: string,
    storeId: string,
    startsAt: Date,
    endsAt: Date,
    capacity: number,
    idempotencyKey: string,
  ) {
    const res = await this.booking.createSession({
      courseId,
      storeId,
      startsAt: timestampFromDate(startsAt),
      endsAt: timestampFromDate(endsAt),
      capacity,
      idempotencyKey,
    });
    if (!res.session) throw new Error("Missing session in response.");
    return res.session;
  }
  async cancelSession(id: string) {
    const res = await this.booking.cancelSession({ id });
    if (!res.session) throw new Error("Missing session in response.");
    return res.session;
  }
  async createProduct(
    storeId: string,
    name: string,
    priceCents: number,
    idempotencyKey: string,
    durationDays = 30,
  ) {
    const res = await this.payment.createProduct({
      storeId,
      name,
      priceCents: BigInt(priceCents),
      durationDays,
      idempotencyKey,
    });
    if (!res.product) throw new Error("Missing product in response.");
    return res.product;
  }
  async updateProduct(
    id: string,
    name: string,
    priceCents: number,
    active: boolean,
  ) {
    const res = await this.payment.updateProduct({
      id,
      name,
      priceCents: BigInt(priceCents),
      active,
    });
    if (!res.product) throw new Error("Missing product in response.");
    return res.product;
  }
  async createBooking(sessionId: string, idempotencyKey: string) {
    const res = await this.booking.createBooking({ sessionId, idempotencyKey });
    if (!res.booking) throw new Error("Missing booking in response.");
    return res.booking;
  }
  async cancelBooking(bookingId: string) {
    const res = await this.booking.cancelBooking({ bookingId });
    if (!res.booking) throw new Error("Missing booking in response.");
    return res.booking;
  }
  async createOrder(productId: string, idempotencyKey: string) {
    const res = await this.payment.createOrder({ productId, idempotencyKey });
    if (!res.order) throw new Error("Missing order in response.");
    return res.order;
  }
  async initiatePayment(orderId: string, idempotencyKey: string) {
    return this.payment.initiatePayment({ orderId, idempotencyKey });
  }
  async simulateMockPayment(
    orderId: string,
    outcome: "succeeded" | "failed",
    idempotencyKey: string,
  ) {
    const res = await this.payment.simulateMockPayment({
      orderId,
      outcome:
        outcome === "succeeded"
          ? PaymentOutcome.SUCCEEDED
          : PaymentOutcome.FAILED,
      idempotencyKey,
    });
    if (!res.order) throw new Error("Missing order in response.");
    return res.order;
  }
  async cancelOrder(orderId: string) {
    const res = await this.payment.cancelOrder({ orderId });
    if (!res.order) throw new Error("Missing order in response.");
    return res.order;
  }
  async refundOrder(orderId: string, idempotencyKey: string) {
    const res = await this.payment.refundOrder({ orderId, idempotencyKey });
    if (!res.order) throw new Error("Missing order in response.");
    return res.order;
  }
  async createPass(storeId: string) {
    const res = await this.access.createPass({ storeId });
    if (!res.pass) throw new Error("Missing access pass in response.");
    return res.pass;
  }
  async verifyPass(token: string, storeId: string, deviceName: string) {
    return this.access.verifyPass({ token, storeId, deviceName });
  }
}
