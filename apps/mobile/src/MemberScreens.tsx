import { useEffect, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { BookingStatus } from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  CardStatus,
  OrderStatus,
} from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  bookingStatusLabel,
  cancellationReasonLabel,
  cardStatusLabel,
  EntryPassController,
  formatDateTime,
  formatDay,
  formatMoney,
  orderStatusLabel,
  sessionIsBookable,
} from "@app/lefit-core";
import type { MobileShellContext } from "./shell/types";
import { Button, Card, Choice, Empty, Field } from "./shell/ui";
import { useMobileLeFit, useMobileLeFitState } from "./lefit/context";

export function Discover({ styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();
  const [storeId, setStoreId] = useState("");

  useEffect(() => {
    if (!storeId && state.catalog.stores[0]) {
      setStoreId(state.catalog.stores[0].id);
    }
  }, [state.catalog.stores, storeId]);

  const sessions = state.catalog.sessions.filter(
    (session) => !storeId || session.storeId === storeId,
  );

  return (
    <>
      <View style={styles.choices}>
        <Choice
          label={t("selectStore")}
          active={!storeId}
          onPress={() => setStoreId("")}
          styles={styles}
        />
        {state.catalog.stores.map((store) => (
          <Choice
            key={store.id}
            label={store.name}
            active={storeId === store.id}
            onPress={() => setStoreId(store.id)}
            styles={styles}
          />
        ))}
      </View>
      {sessions.length === 0 ? (
        <Empty label={t("noSessions")} styles={styles} />
      ) : (
        sessions.map((session) => (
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
              {formatDateTime(session.startsAt)} —{" "}
              {formatDateTime(session.endsAt)}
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
        ))
      )}
    </>
  );
}

export function Bookings({ styles, t }: MobileShellContext) {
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
              {formatDateTime(booking.startsAt)}
            </Text>
            {reason ? <Text style={styles.subtitle}>{reason}</Text> : null}
            {booking.status === BookingStatus.BOOKED && (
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

export function Membership({ styles, t }: MobileShellContext) {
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
              {t("validUntil")} {formatDay(card.expiresAt)}
            </Text>
          </View>
        </Card>
      ))}

      <Text style={styles.sectionTitle}>{t("buyMembership")}</Text>
      {state.catalog.products.map((product) => (
        <Card key={product.id} styles={styles}>
          <Text style={styles.cardTitle}>{product.name}</Text>
          <Text style={styles.subtitle}>
            {product.storeName} · {product.durationDays}d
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
            {order.status === OrderStatus.PENDING && (
              <Button
                label={t("pay")}
                disabled={state.pending}
                onPress={() => {
                  void lefit.payPendingOrder(order.id).catch(() => undefined);
                }}
                styles={styles}
              />
            )}
          </Card>
        ))
      )}
    </>
  );
}

export function EntryPass({ styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();
  const activeCards = state.member.cards.filter(
    (card) => card.status === CardStatus.ACTIVE,
  );
  const [storeId, setStoreId] = useState("");
  const [controller] = useState(() => new EntryPassController(lefit));
  const passState = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );

  useEffect(() => {
    if (!storeId && activeCards[0]) {
      setStoreId(activeCards[0].storeId);
    }
  }, [activeCards, storeId]);

  useEffect(() => {
    controller.start(storeId);
    return () => controller.stop();
  }, [controller, storeId]);

  return (
    <Card styles={styles}>
      <Text style={styles.cardTitle}>
        {activeCards.find((card) => card.storeId === storeId)?.storeName ??
          t("entryPass")}
      </Text>
      {activeCards.length > 1 && (
        <View style={styles.choices}>
          {activeCards.map((card) => (
            <Choice
              key={card.id}
              label={card.storeName}
              active={storeId === card.storeId}
              onPress={() => setStoreId(card.storeId)}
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
          label={storeId ? t("loading") : t("buyMembership")}
          styles={styles}
        />
      )}
      {passState.expiresAt && (
        <Text style={styles.subtitle}>
          {t("validUntil")} {passState.expiresAt.toLocaleTimeString()}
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
