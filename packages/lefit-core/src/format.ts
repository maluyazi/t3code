import { timestampDate, type Timestamp } from "@bufbuild/protobuf/wkt";
import { AccessDenialReason } from "@app/api/lefit/access/v1/access_pb.ts";
import {
  BookingStatus,
  CancellationReason,
  type Booking,
  type ClassSession,
} from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  CardStatus,
  OrderStatus,
  type MembershipCard,
} from "@app/api/lefit/payment/v1/payment_pb.ts";

export type TranslateFn = (key: string) => string;

export function formatMoney(cents: bigint | number) {
  return `¥${(Number(cents) / 100).toFixed(2)}`;
}

export function formatDateTime(
  timestamp: Timestamp | undefined,
  locale?: string,
) {
  if (!timestamp) return "—";
  return timestampDate(timestamp).toLocaleString(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDay(timestamp: Timestamp | undefined, locale?: string) {
  if (!timestamp) return "—";
  return timestampDate(timestamp).toLocaleDateString(locale);
}

export function bookingStatusLabel(status: BookingStatus, t: TranslateFn) {
  switch (status) {
    case BookingStatus.BOOKED:
      return t("booked");
    case BookingStatus.CANCELLED:
      return t("cancelled");
    case BookingStatus.COMPLETED:
      return t("completed");
    default:
      return t("booked");
  }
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
  switch (status) {
    case OrderStatus.PAID:
      return t("paid");
    case OrderStatus.REFUNDED:
      return t("refunded");
    case OrderStatus.CANCELLED:
      return t("cancelled");
    case OrderStatus.PENDING:
    default:
      return t("pending");
  }
}

export function cardStatusLabel(status: CardStatus, t: TranslateFn) {
  switch (status) {
    case CardStatus.ACTIVE:
      return t("active");
    case CardStatus.REFUNDED:
      return t("refunded");
    case CardStatus.EXPIRED:
    default:
      return t("expired");
  }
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

export function sessionIsCancellable(session: ClassSession, now = new Date()) {
  return (
    !session.cancelledAt &&
    Boolean(session.startsAt) &&
    timestampDate(session.startsAt!) > now
  );
}

export function sessionIsBookable(session: ClassSession, now = new Date()) {
  return (
    sessionIsCancellable(session, now) && session.bookedCount < session.capacity
  );
}

export function bookingIsCancellable(booking: Booking, now = new Date()) {
  return (
    booking.status === BookingStatus.BOOKED &&
    Boolean(booking.startsAt) &&
    timestampDate(booking.startsAt!) > now
  );
}

export function cardCoversTime(card: MembershipCard, at: Date) {
  if (card.status !== CardStatus.ACTIVE || !card.startsAt || !card.expiresAt) {
    return false;
  }
  const startsAt = timestampDate(card.startsAt);
  const expiresAt = timestampDate(card.expiresAt);
  return startsAt <= at && expiresAt > at;
}

export function cardIsActive(card: MembershipCard, now = new Date()) {
  return cardCoversTime(card, now);
}

export function toDateTimeLocalInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
