import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { BookingService } from "@app/api/lefit/booking/v1/booking_pb.ts";
import { PaymentService } from "@app/api/lefit/payment/v1/payment_pb.ts";
import { AccessService } from "@app/api/lefit/access/v1/access_pb.ts";

export class RemoteLeFitApi {
  private readonly booking;
  private readonly payment;
  private readonly access;

  constructor(baseUrl: string, getToken: () => string | undefined) {
    const transport = createConnectTransport({
      baseUrl,
      useBinaryFormat: false,
      interceptors: [
        (next) => (request) => {
          const token = getToken();
          if (token) request.header.set("authorization", `Bearer ${token}`);
          return next(request);
        },
      ],
    });
    this.booking = createClient(BookingService, transport);
    this.payment = createClient(PaymentService, transport);
    this.access = createClient(AccessService, transport);
  }

  listStores = () => this.booking.listStores({ pageSize: 100 });
  listCourses = () => this.booking.listCourses({ pageSize: 100 });
  listSessions = (storeId = "") =>
    this.booking.listSessions({
      storeId,
      from: timestampFromDate(new Date(Date.now() - 86_400_000)),
      pageSize: 100,
    });
  listProducts = (storeId = "") => this.payment.listProducts({ storeId });
  listMyBookings = () => this.booking.listMyBookings({ pageSize: 100 });
  listMyOrders = () => this.payment.listMyOrders({});
  listMyCards = () => this.payment.listMyCards({});
  listOrders = () => this.payment.listOrders({});
  listRecords = (storeId = "") =>
    this.access.listRecords({ storeId, pageSize: 100 });

  createStore = (name: string, address: string) =>
    this.booking.createStore({ name, address });
  createCourse = (
    name: string,
    description: string,
    coachName: string,
    coachBio: string,
  ) => this.booking.createCourse({ name, description, coachName, coachBio });
  createSession = (
    courseId: string,
    storeId: string,
    startsAt: Date,
    endsAt: Date,
    capacity: number,
  ) =>
    this.booking.createSession({
      courseId,
      storeId,
      startsAt: timestampFromDate(startsAt),
      endsAt: timestampFromDate(endsAt),
      capacity,
    });
  cancelSession = (id: string) => this.booking.cancelSession({ id });
  createProduct = (
    storeId: string,
    name: string,
    priceCents: number,
    durationDays = 30,
  ) =>
    this.payment.createProduct({
      storeId,
      name,
      priceCents: BigInt(priceCents),
      durationDays,
    });

  createBooking = (sessionId: string, idempotencyKey: string) =>
    this.booking.createBooking({ sessionId, idempotencyKey });
  cancelBooking = (bookingId: string) =>
    this.booking.cancelBooking({ bookingId });
  createOrder = (productId: string, idempotencyKey: string) =>
    this.payment.createOrder({ productId, idempotencyKey });
  payOrder = (
    orderId: string,
    mockOutcome: "success" | "failed",
    idempotencyKey: string,
  ) => this.payment.payOrder({ orderId, mockOutcome, idempotencyKey });
  cancelOrder = (orderId: string) => this.payment.cancelOrder({ orderId });
  refundOrder = (orderId: string) => this.payment.refundOrder({ orderId });
  createPass = (storeId: string) => this.access.createPass({ storeId });
  verifyPass = (token: string, storeId: string, deviceName: string) =>
    this.access.verifyPass({ token, storeId, deviceName });
}
