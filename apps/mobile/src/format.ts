import { timestampDate, type Timestamp } from "@bufbuild/protobuf/wkt";
import { BookingStatus } from "@app/api/lefit/booking/v1/booking_pb.ts";
import { OrderStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import type { Translate } from "./ui";

export function formatDate(value: Timestamp | undefined) {
  return value ? timestampDate(value).toLocaleString() : "—";
}
export function formatDay(value: Timestamp | undefined) {
  return value ? timestampDate(value).toLocaleDateString() : "—";
}
export function money(cents: bigint) {
  return `¥${(Number(cents) / 100).toFixed(2)}`;
}
export function bookingStatus(status: BookingStatus, t: Translate) {
  if (status === BookingStatus.CANCELLED) return t("cancelled");
  if (status === BookingStatus.COMPLETED) return t("completed");
  return t("booked");
}
export function orderStatus(status: OrderStatus, t: Translate) {
  switch (status) {
    case OrderStatus.PENDING:
      return t("pending");
    case OrderStatus.PAID:
      return t("paid");
    case OrderStatus.REFUNDED:
      return t("refunded");
    case OrderStatus.CANCELLED:
      return t("cancelled");
    default:
      return "—";
  }
}
