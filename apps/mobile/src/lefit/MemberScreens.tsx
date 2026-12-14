import { useEffect, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { BookingStatus } from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  CardStatus,
  OrderStatus,
} from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  bookingIsCancellable,
  bookingStatusLabel,
  cancellationReasonLabel,
  cardCoversTime,
  cardIsActive,
  cardStatusLabel,
  EntryPassController,
  formatDateTime,
  formatDay,
  formatMoney,
  orderStatusLabel,
  sessionIsBookable,
} from "@app/lefit-core";
import type { MobileShellContext } from "../shell/types";
import { Button, Card, Choice, Empty, Field } from "../shell/ui";
import { useMobileLeFit, useMobileLeFitState } from "./context";

export function Discover({ locale, styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);

  const storeId =
    selectedStoreId !== null
      ? selectedStoreId
      : (state.catalog.stores[0]?.id ?? "");

  const sessions = state.catalog.sessions.filter(
    (session) => !storeId || session.storeId === storeId,
  );

  return (
    <>
      <View style={styles.choices}>
        <Choice
          label={t("selectStore")}
          active={!storeId}
          onPress={() => setSelectedStoreId("")}
          styles={styles}
        />
        {state.catalog.stores.map((store) => (
          <Choice
            key={store.id}
            label={store.name}
            active={storeId === store.id}
            onPress={() => setSelectedStoreId(store.id)}
            styles={styles}
          />
        ))}
      </View>
      {sessions.length === 0 ? (
        <Empty label={t("noSessions")} styles={styles} />
      ) : (
        sessions.map((session) => {
          const sessionStart = session.startsAt
            ? timestampDate(session.startsAt)
            : undefined;
          const covered = sessionStart
            ? state.member.cards.some(
                (card) =>
                  card.storeId === session.storeId &&
                  cardCoversTime(card, sessionStart),
              )
            : false;
          return (
            <Card key={session.id} styles={styles}>
              <View style={styles.row}>
                <Text style={styles.cardTitle}>{session.courseName}</Text>
                <Text style={styles.badge}>
                  {session.bookedCount}/{session.capacity}
                </Text>
              </View>
              <Text style={styles.subtitle}>
                {session.storeName} · {session.coachName}
              </Text>
              <Text style={styles.subtitle}>
                {formatDateTime(session.startsAt, locale)} —{" "}
                {formatDateTime(session.endsAt, locale)}
              </Text>
              <Text style={covered ? styles.success : styles.subtitle}>
                {covered ? t("active") : t("buyMembership")}
              </Text>
              {session.cancelledAt ? (
                <Text style={styles.danger}>{t("cancelled")}</Text>
              ) : (
                <Button
                  label={
                    session.bookedCount >= session.capacity
                      ? t("full")
                      : t("book")
                  }
                  disabled={state.pending || !sessionIsBookable(session)}
                  onPress={() => {
                    void lefit.book(session.id).catch(() => undefined);
                  }}
                  styles={styles}
                />
              )}
            </Card>
          );
        })
      )}
    </>
  );
}

export function Bookings({ locale, styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();

  if (state.member.bookings.length === 0) {
    return <Empty label={t("noBookings")} styles={styles} />;
  }
  return (
    <>
      {state.member.bookings.map((booking) => {
        const reason = cancellationReasonLabel(booking.cancellationReason, t);
        return (
          <Card key={booking.id} styles={styles}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{booking.courseName}</Text>
              <Text
                style={
                  booking.status === BookingStatus.CANCELLED
                    ? styles.danger
                    : styles.success
                }
              >
                {bookingStatusLabel(booking.status, t)}
              </Text>
            </View>
            <Text style={styles.subtitle}>
              {booking.storeName} · {booking.coachName}
            </Text>
            <Text style={styles.subtitle}>
              {formatDateTime(booking.startsAt, locale)}
            </Text>
            {reason ? <Text style={styles.subtitle}>{reason}</Text> : null}
            {bookingIsCancellable(booking) && (
              <Button
                secondary
                label={t("cancel")}
                disabled={state.pending}
                onPress={() => {
                  void lefit.cancelBooking(booking.id).catch(() => undefined);
                }}
                styles={styles}
              />
            )}
          </Card>
        );
      })}
    </>
  );
}

export function Membership({ locale, styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();

  return (
    <>
      <Text style={styles.sectionTitle}>{t("membership")}</Text>
      {state.member.cards.map((card) => (
        <Card key={card.id} styles={styles}>
          <View style={styles.membership}>
            <View style={styles.row}>
              <Text style={styles.membershipTitle}>{card.storeName}</Text>
              <Text
                style={
                  card.status === CardStatus.ACTIVE
                    ? styles.success
                    : styles.danger
                }
              >
                {cardStatusLabel(card.status, t)}
              </Text>
            </View>
            <Text style={styles.membershipText}>
              {t("validUntil")} {formatDay(card.expiresAt, locale)}
            </Text>
            {card.owedDays > 0 && (
              <Text style={styles.membershipText}>
                {t("owedDays")}: {card.owedDays}
                {t("daysUnit")}
              </Text>
            )}
          </View>
        </Card>
      ))}

      <Text style={styles.sectionTitle}>{t("buyMembership")}</Text>
      {state.catalog.products.map((product) => (
        <Card key={product.id} styles={styles}>
          <Text style={styles.cardTitle}>{product.name}</Text>
          <Text style={styles.subtitle}>
            {product.storeName} · {product.durationDays}
            {t("daysUnit")}
          </Text>
          <Button
            label={`${t("pay")} · ${formatMoney(product.priceCents)}`}
            disabled={state.pending}
            onPress={() => {
              void lefit
                .purchase(product.id, "succeeded")
                .catch(() => undefined);
            }}
            styles={styles}
          />
          <Button
            secondary
            label={t("simulateFailure")}
            disabled={state.pending}
            onPress={() => {
              void lefit.purchase(product.id, "failed").catch(() => undefined);
            }}
            styles={styles}
          />
        </Card>
      ))}

      <Text style={styles.sectionTitle}>{t("orders")}</Text>
      {state.member.orders.length === 0 ? (
        <Empty label={t("noOrders")} styles={styles} />
      ) : (
        state.member.orders.map((order) => (
          <Card key={order.id} styles={styles}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{order.productName}</Text>
              <Text
                style={
                  order.status === OrderStatus.PAID
                    ? styles.success
                    : styles.danger
                }
              >
                {orderStatusLabel(order.status, t)}
              </Text>
            </View>
            <Text style={styles.subtitle}>
              {order.storeName} · {formatMoney(order.priceCents)}
            </Text>
            {order.refundOwedDays > 0 && (
              <Text style={styles.danger}>
                {t("owedDays")}: {order.refundOwedDays}
                {t("daysUnit")}
              </Text>
            )}
            {order.status === OrderStatus.PENDING && (
              <>
                <Button
                  label={t("pay")}
                  disabled={state.pending}
                  onPress={() => {
                    void lefit
                      .payPendingOrder(order.id, "succeeded")
                      .catch(() => undefined);
                  }}
                  styles={styles}
                />
                <Button
                  secondary
                  label={t("simulateFailure")}
                  disabled={state.pending}
                  onPress={() => {
                    void lefit
                      .payPendingOrder(order.id, "failed")
                      .catch(() => undefined);
                  }}
                  styles={styles}
                />
                <Button
                  secondary
                  label={t("cancel")}
                  disabled={state.pending}
                  onPress={() => {
                    void lefit.cancelOrder(order.id).catch(() => undefined);
                  }}
                  styles={styles}
                />
              </>
            )}
          </Card>
        ))
      )}
    </>
  );
}

export function EntryPass({ locale, styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();
  const activeCards = state.member.cards.filter((card) => cardIsActive(card));
  const [selectedStoreId, setSelectedStoreId] = useState("");
  const [controller] = useState(() => new EntryPassController(lefit));
  const passState = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );

  const effectiveStoreId = activeCards.some(
    (card) => card.storeId === selectedStoreId,
  )
    ? selectedStoreId
    : (activeCards[0]?.storeId ?? "");

  useEffect(() => {
    controller.start(effectiveStoreId);
    return () => controller.stop();
  }, [controller, effectiveStoreId]);

  return (
    <Card styles={styles}>
      <Text style={styles.cardTitle}>
        {activeCards.find((card) => card.storeId === effectiveStoreId)
          ?.storeName ?? t("entryPass")}
      </Text>
      {activeCards.length > 1 && (
        <View style={styles.choices}>
          {activeCards.map((card) => (
            <Choice
              key={card.id}
              label={card.storeName}
              active={effectiveStoreId === card.storeId}
              onPress={() => setSelectedStoreId(card.storeId)}
              styles={styles}
            />
          ))}
        </View>
      )}
      {passState.token ? (
        <View style={styles.qr}>
          <QRCode value={passState.token} size={220} />
        </View>
      ) : (
        <Empty
          label={effectiveStoreId ? t("loading") : t("buyMembership")}
          styles={styles}
        />
      )}
      {passState.expiresAt && (
        <Text style={styles.subtitle}>
          {t("validUntil")} {passState.expiresAt.toLocaleTimeString(locale)}
        </Text>
      )}
      {passState.error ? (
        <Text style={styles.error}>{passState.error}</Text>
      ) : null}
      <Field
        label={t("currentPass")}
        value={passState.token}
        editable={false}
        multiline
        styles={styles}
      />
      <Text style={styles.subtitle}>{t("passFooter")}</Text>
    </Card>
  );
}
