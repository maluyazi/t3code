import { timestampDate } from "@bufbuild/protobuf/wkt";
import {
  BookingStatus,
  type Booking,
  type ClassSession,
} from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  CardStatus,
  OrderStatus,
  type MembershipOrder,
} from "@app/api/lefit/payment/v1/payment_pb.ts";
import type { MessageKey } from "@app/ui-core";

export const date = (value: Parameters<typeof timestampDate>[0] | undefined) =>
  value
    ? timestampDate(value).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
export const fullDate = (
  value: Parameters<typeof timestampDate>[0] | undefined,
) => (value ? timestampDate(value).toLocaleDateString() : "—");
export const money = (cents: number | bigint) =>
  `¥${(Number(cents) / 100).toFixed(2)}`;

export function bookingStatus(
  booking: Booking,
  t: (key: MessageKey) => string,
) {
  if (booking.status === BookingStatus.CANCELLED) return t("cancelled");
  if (booking.status === BookingStatus.COMPLETED) return t("completed");
  return t("booked");
}

export function orderStatus(
  order: MembershipOrder,
  t: (key: MessageKey) => string,
) {
  const labels: Record<OrderStatus, string> = {
    [OrderStatus.UNSPECIFIED]: "—",
    [OrderStatus.PENDING]: t("pending"),
    [OrderStatus.PAID]: t("paid"),
    [OrderStatus.REFUNDED]: t("refunded"),
    [OrderStatus.CANCELLED]: t("cancelled"),
  };
  return labels[order.status];
}

export function cardStatus(status: CardStatus, t: (key: MessageKey) => string) {
  if (status === CardStatus.ACTIVE) return t("active");
  if (status === CardStatus.REFUNDED) return t("refunded");
  return t("expired");
}

export function sessionIsBookable(session: ClassSession) {
  return (
    !session.cancelledAt &&
    session.startsAt &&
    timestampDate(session.startsAt) > new Date() &&
    session.bookedCount < session.capacity
  );
}

export function inputDate(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
