import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { displayError, type LeFitController, type LeFitState } from "@app/core";
import { BookingStatus } from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  CardStatus,
  OrderStatus,
} from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  Button,
  Card,
  Choice,
  Empty,
  Field,
  type Styles,
  type Translate,
} from "./ui";
import {
  bookingStatus,
  formatDate,
  formatDay,
  money,
  orderStatus,
} from "./format";

interface MemberProps {
  state: LeFitState;
  lefit: LeFitController;
  styles: Styles;
  t: Translate;
}

export function Discover({ state, lefit, styles, t }: MemberProps) {
  const [storeId, setStoreId] = useState("");
  useEffect(() => {
    if (!storeId && state.stores[0]) setStoreId(state.stores[0].id);
  }, [state.stores, storeId]);
  const sessions = state.sessions.filter(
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
        {state.stores.map((store) => (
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
              {formatDate(session.startsAt)} — {formatDate(session.endsAt)}
            </Text>
            {session.cancelledAt ? (
              <Text style={styles.danger}>{t("cancelled")}</Text>
            ) : (
              <Button
                label={
                  session.bookedCount >= session.capacity ? "Full" : t("book")
                }
                disabled={
                  state.pending ||
                  session.bookedCount >= session.capacity ||
                  !session.startsAt ||
                  timestampDate(session.startsAt) <= new Date()
                }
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

export function Bookings({ state, lefit, styles, t }: MemberProps) {
  if (state.bookings.length === 0)
    return <Empty label={t("noBookings")} styles={styles} />;
  return (
    <>
      {state.bookings.map((booking) => (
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
              {bookingStatus(booking.status, t)}
            </Text>
          </View>
          <Text style={styles.subtitle}>
            {booking.storeName} · {booking.coachName}
          </Text>
          <Text style={styles.subtitle}>{formatDate(booking.startsAt)}</Text>
          {booking.cancellationReason ? (
            <Text style={styles.subtitle}>{booking.cancellationReason}</Text>
          ) : null}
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
      ))}
    </>
  );
}

export function Membership({ state, lefit, styles, t }: MemberProps) {
  return (
    <>
      <Text style={styles.sectionTitle}>{t("membership")}</Text>
      {state.cards.map((card) => (
        <Card key={card.id} styles={styles}>
          <View style={styles.membership}>
            <Text style={styles.membershipTitle}>{card.storeName}</Text>
            <Text style={styles.membershipText}>
              {t("validUntil")} {formatDay(card.expiresAt)}
            </Text>
            <Text
              style={
                card.status === CardStatus.ACTIVE
                  ? styles.success
                  : styles.danger
              }
            >
              {card.status === CardStatus.ACTIVE
                ? t("active")
                : card.status === CardStatus.REFUNDED
                  ? t("refunded")
                  : t("expired")}
            </Text>
          </View>
        </Card>
      ))}
      <Text style={styles.sectionTitle}>{t("buyMembership")}</Text>
      {state.products
        .filter((product) => product.active)
        .map((product) => (
          <Card key={product.id} styles={styles}>
            <Text style={styles.cardTitle}>{product.name}</Text>
            <Text style={styles.subtitle}>{product.storeName} · 30 days</Text>
            <Text style={styles.price}>{money(product.priceCents)}</Text>
            <Button
              label={`${t("pay")} · ${money(product.priceCents)}`}
              disabled={state.pending}
              onPress={() => {
                void lefit.purchase(product.id).catch(() => undefined);
              }}
              styles={styles}
            />
            <Button
              secondary
              label="Simulate failed payment"
              disabled={state.pending}
              onPress={() => {
                void lefit
                  .purchase(product.id, "failed")
                  .catch(() => undefined);
              }}
              styles={styles}
            />
          </Card>
        ))}
      <Text style={styles.sectionTitle}>{t("orders")}</Text>
      {state.orders.length === 0 ? (
        <Empty label={t("noOrders")} styles={styles} />
      ) : (
        state.orders.map((order) => (
          <Card key={order.id} styles={styles}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{order.productName}</Text>
              <Text style={styles.badge}>{orderStatus(order.status, t)}</Text>
            </View>
            <Text style={styles.subtitle}>
              {order.storeName} · {money(order.priceCents)}
            </Text>
            {order.status === OrderStatus.PENDING && (
              <View style={styles.choices}>
                <Button
                  label={t("pay")}
                  onPress={() => {
                    void lefit.pay(order.id).catch(() => undefined);
                  }}
                  styles={styles}
                />
                <Button
                  secondary
                  label={t("cancel")}
                  onPress={() => {
                    void lefit.cancelOrder(order.id).catch(() => undefined);
                  }}
                  styles={styles}
                />
              </View>
            )}
          </Card>
        ))
      )}
    </>
  );
}

export function EntryPass({ state, lefit, styles, t }: MemberProps) {
  const activeCards = state.cards.filter(
    (card) => card.status === CardStatus.ACTIVE,
  );
  const [storeId, setStoreId] = useState("");
  const [token, setToken] = useState("");
  const [expiresAt, setExpiresAt] = useState<Date>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!activeCards.some((card) => card.storeId === storeId))
      setStoreId(activeCards[0]?.storeId ?? "");
  }, [activeCards, storeId]);
  useEffect(() => {
    if (!storeId) {
      setToken("");
      return;
    }
    let active = true;
    const refresh = async () => {
      try {
        const pass = await lefit.createPass(storeId);
        if (active) {
          setToken(pass.token);
          setExpiresAt(
            pass.expiresAt ? timestampDate(pass.expiresAt) : undefined,
          );
          setError("");
        }
      } catch (error) {
        if (active) {
          setError(displayError(error));
          setToken("");
        }
      }
    };
    void refresh();
    const interval = setInterval(() => void refresh(), 45_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [storeId, lefit]);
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
      {token ? (
        <View style={styles.qr}>
          <QRCode value={token} size={220} />
        </View>
      ) : (
        <Empty
          label={storeId ? t("loading") : t("buyMembership")}
          styles={styles}
        />
      )}
      {expiresAt && (
        <Text style={styles.subtitle}>
          {t("validUntil")} {expiresAt.toLocaleTimeString()}
        </Text>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Field
        label={t("currentPass")}
        value={token}
        editable={false}
        multiline
        styles={styles}
      />
      <Text style={styles.subtitle}>
        Online verification · Single use · Automatic rotation
      </Text>
    </Card>
  );
}
