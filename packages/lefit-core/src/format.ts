import { timestampDate, type Timestamp } from "@bufbuild/protobuf/wkt";
import { AccessDenialReason } from "@app/api/lefit/access/v1/access_pb.ts";
import {
  BookingStatus,
  CancellationReason,
  type ClassSession,
} from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  CardStatus,
  OrderStatus,
} from "@app/api/lefit/payment/v1/payment_pb.ts";

export type TranslateFn = (key: string) => string;

export function formatMoney(cents: bigint | number) {
  return `¥${(Number(cents) / 100).toFixed(2)}`;
}

export function formatDateTime(timestamp: Timestamp | undefined) {
  if (!timestamp) return "—";
  return timestampDate(timestamp).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDay(timestamp: Timestamp | undefined) {
  if (!timestamp) return "—";
  return timestampDate(timestamp).toLocaleDateString();
}

export function bookingStatusLabel(status: BookingStatus, t: TranslateFn) {
  if (status === BookingStatus.BOOKED) return t("booked");
  if (status === BookingStatus.CANCELLED) return t("cancelled");
  return t("completed");
}

export function cancellationReasonLabel(
  reason: CancellationReason,
  t: TranslateFn,
) {
  switch (reason) {
    case CancellationReason.MEMBER_CANCELLED:
      return t("cancelReasonMember");
    case CancellationReason.CLASS_CANCELLED:
      return t("cancelReasonClass");
    case CancellationReason.MEMBERSHIP_REFUND:
      return t("cancelReasonRefund");
    default:
      return "";
  }
}

export function orderStatusLabel(status: OrderStatus, t: TranslateFn) {
  if (status === OrderStatus.PAID) return t("paid");
  if (status === OrderStatus.REFUNDED) return t("refunded");
  if (status === OrderStatus.CANCELLED) return t("cancelled");
  return t("pending");
}

export function cardStatusLabel(status: CardStatus, t: TranslateFn) {
  if (status === CardStatus.ACTIVE) return t("active");
  if (status === CardStatus.REFUNDED) return t("refunded");
  return t("expired");
}

export function accessDenialReasonLabel(
  reason: AccessDenialReason,
  t: TranslateFn,
) {
  switch (reason) {
    case AccessDenialReason.INVALID_PASS:
      return t("denyInvalidPass");
    case AccessDenialReason.UNKNOWN_PASS:
      return t("denyUnknownPass");
    case AccessDenialReason.STORE_MISMATCH:
      return t("denyStoreMismatch");
    case AccessDenialReason.EXPIRED:
      return t("denyExpired");
    case AccessDenialReason.ALREADY_USED:
      return t("denyAlreadyUsed");
    case AccessDenialReason.NO_VALID_MEMBERSHIP:
      return t("denyNoValidMembership");
    default:
      return "";
  }
}

export function sessionIsBookable(session: ClassSession, now = new Date()) {
  return (
    !session.cancelledAt &&
    Boolean(session.startsAt) &&
    timestampDate(session.startsAt!) > now &&
    session.bookedCount < session.capacity
  );
}

export function toDateTimeLocalInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
