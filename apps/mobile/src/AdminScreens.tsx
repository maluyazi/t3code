import { useState } from "react";
import { Alert, Text, View } from "react-native";
import type { VerifyPassResponse } from "@app/api/lefit/access/v1/access_pb.ts";
import { OrderStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  accessDenialReasonLabel,
  formatDateTime,
  formatMoney,
  orderStatusLabel,
} from "@app/lefit-core";
import type { MobileShellContext } from "./shell/types";
import { Button, Card, Choice, Empty, Field } from "./shell/ui";
import { useMobileLeFit, useMobileLeFitState } from "./lefit/context";

export function Operations({ styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();

  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [courseName, setCourseName] = useState("");
  const [description, setDescription] = useState("");
  const [coachName, setCoachName] = useState("");
  const [coachBio, setCoachBio] = useState("");
  const [sessionStoreId, setSessionStoreId] = useState("");
  const [sessionCourseId, setSessionCourseId] = useState("");
  const [startsInHours, setStartsInHours] = useState("24");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [capacity, setCapacity] = useState("10");
  const [productStoreId, setProductStoreId] = useState("");
  const [productName, setProductName] = useState("");
  const [priceYuan, setPriceYuan] = useState("199");

  const activeSessionStore =
    sessionStoreId || state.catalog.stores[0]?.id || "";
  const activeSessionCourse =
    sessionCourseId || state.catalog.courses[0]?.id || "";
  const activeProductStore =
    productStoreId || state.catalog.stores[0]?.id || "";

  return (
    <>
      <Card styles={styles}>
        <Text style={styles.sectionTitle}>{t("createStore")}</Text>
        <Field
          label={t("storeName")}
          value={storeName}
          onChangeText={setStoreName}
          styles={styles}
        />
        <Field
          label={t("address")}
          value={address}
          onChangeText={setAddress}
          styles={styles}
        />
        <Button
          label={t("create")}
          disabled={state.pending}
          onPress={() => {
            void lefit
              .createStore(storeName, address)
              .then(() => {
                setStoreName("");
                setAddress("");
              })
              .catch(() => undefined);
          }}
          styles={styles}
        />
      </Card>

      <Card styles={styles}>
        <Text style={styles.sectionTitle}>{t("createCourse")}</Text>
        <Field
          label={t("courseName")}
          value={courseName}
          onChangeText={setCourseName}
          styles={styles}
        />
        <Field
          label={t("description")}
          value={description}
          onChangeText={setDescription}
          styles={styles}
        />
        <Field
          label={t("coachName")}
          value={coachName}
          onChangeText={setCoachName}
          styles={styles}
        />
        <Field
          label={t("coachBio")}
          value={coachBio}
          onChangeText={setCoachBio}
          styles={styles}
        />
        <Button
          label={t("create")}
          disabled={state.pending}
          onPress={() => {
            void lefit
              .createCourse(courseName, description, coachName, coachBio)
              .then(() => {
                setCourseName("");
                setDescription("");
                setCoachName("");
                setCoachBio("");
              })
              .catch(() => undefined);
          }}
          styles={styles}
        />
      </Card>

      <Card styles={styles}>
        <Text style={styles.sectionTitle}>{t("createSession")}</Text>
        <View style={styles.choices}>
          {state.catalog.stores.map((store) => (
            <Choice
              key={store.id}
              label={store.name}
              active={activeSessionStore === store.id}
              onPress={() => setSessionStoreId(store.id)}
              styles={styles}
            />
          ))}
        </View>
        <View style={styles.choices}>
          {state.catalog.courses.map((course) => (
            <Choice
              key={course.id}
              label={course.name}
              active={activeSessionCourse === course.id}
              onPress={() => setSessionCourseId(course.id)}
              styles={styles}
            />
          ))}
        </View>
        <Field
          label={t("startTime")}
          value={startsInHours}
          onChangeText={setStartsInHours}
          keyboardType="number-pad"
          styles={styles}
        />
        <Field
          label={t("endTime")}
          value={durationMinutes}
          onChangeText={setDurationMinutes}
          keyboardType="number-pad"
          styles={styles}
        />
        <Field
          label={t("capacity")}
          value={capacity}
          onChangeText={setCapacity}
          keyboardType="number-pad"
          styles={styles}
        />
        <Button
          label={t("create")}
          disabled={state.pending}
          onPress={() => {
            const startsAt = new Date(
              Date.now() + Number(startsInHours) * 3_600_000,
            );
            const endsAt = new Date(
              startsAt.getTime() + Number(durationMinutes) * 60_000,
            );
            void lefit
              .createSession(
                activeSessionCourse,
                activeSessionStore,
                startsAt,
                endsAt,
                Number(capacity),
              )
              .catch(() => undefined);
          }}
          styles={styles}
        />
      </Card>

      <Card styles={styles}>
        <Text style={styles.sectionTitle}>{t("createProduct")}</Text>
        <View style={styles.choices}>
          {state.catalog.stores.map((store) => (
            <Choice
              key={store.id}
              label={store.name}
              active={activeProductStore === store.id}
              onPress={() => setProductStoreId(store.id)}
              styles={styles}
            />
          ))}
        </View>
        <Field
          label={t("productName")}
          value={productName}
          onChangeText={setProductName}
          styles={styles}
        />
        <Field
          label={t("price")}
          value={priceYuan}
          onChangeText={setPriceYuan}
          keyboardType="decimal-pad"
          styles={styles}
        />
        <Button
          label={t("create")}
          disabled={state.pending}
          onPress={() => {
            void lefit
              .createProduct(
                activeProductStore,
                productName,
                Math.round(Number(priceYuan) * 100),
              )
              .then(() => setProductName(""))
              .catch(() => undefined);
          }}
          styles={styles}
        />
      </Card>
    </>
  );
}

export function Orders({ styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();

  if (state.admin.orders.length === 0) {
    return <Empty label={t("noOrders")} styles={styles} />;
  }
  return (
    <>
      {state.admin.orders.map((order) => (
        <Card key={order.id} styles={styles}>
          <View style={styles.row}>
            <Text style={styles.cardTitle}>{order.productName}</Text>
            <Text style={styles.badge}>
              {orderStatusLabel(order.status, t)}
            </Text>
          </View>
          <Text style={styles.subtitle}>
            {order.storeName} · {formatMoney(order.priceCents)}
          </Text>
          {order.status === OrderStatus.PAID && (
            <Button
              secondary
              label={t("refund")}
              disabled={state.pending}
              onPress={() => {
                Alert.alert(t("refund"), t("confirmRefund"), [
                  { text: t("cancel"), style: "cancel" },
                  {
                    text: t("refund"),
                    style: "destructive",
                    onPress: () => {
                      void lefit.refundOrder(order.id).catch(() => undefined);
                    },
                  },
                ]);
              }}
              styles={styles}
            />
          )}
        </Card>
      ))}
    </>
  );
}

export function AccessControl({ styles, t }: MobileShellContext) {
  const lefit = useMobileLeFit();
  const state = useMobileLeFitState();
  const [storeId, setStoreId] = useState("");
  const [token, setToken] = useState("");
  const [result, setResult] = useState<VerifyPassResponse | null>(null);
  const selectedStore = storeId || state.catalog.stores[0]?.id || "";

  return (
    <>
      <Card styles={styles}>
        <Text style={styles.subtitle}>{t("scanHint")}</Text>
        <View style={styles.choices}>
          {state.catalog.stores.map((store) => (
            <Choice
              key={store.id}
              label={store.name}
              active={selectedStore === store.id}
              onPress={() => setStoreId(store.id)}
              styles={styles}
            />
          ))}
        </View>
        <Field
          label={t("currentPass")}
          value={token}
          onChangeText={setToken}
          styles={styles}
        />
        <Button
          label={t("verify")}
          onPress={() => {
            void lefit
              .verifyPass(token.trim(), selectedStore, "Mobile Scanner")
              .then(setResult)
              .catch(() => undefined);
          }}
          styles={styles}
        />
        {result && (
          <Text style={result.allowed ? styles.success : styles.danger}>
            {result.allowed
              ? t("allow")
              : `${t("deny")} · ${accessDenialReasonLabel(result.denialReason, t)}`}
          </Text>
        )}
      </Card>

      <Text style={styles.sectionTitle}>{t("accessRecords")}</Text>
      {state.admin.records.map((record) => (
        <Card key={record.id} styles={styles}>
          <View style={styles.row}>
            <Text style={styles.cardTitle}>
              {record.accountName || record.accountId || "—"}
            </Text>
            <Text style={record.allowed ? styles.success : styles.danger}>
              {record.allowed
                ? t("allow")
                : accessDenialReasonLabel(record.denialReason, t) || t("deny")}
            </Text>
          </View>
          <Text style={styles.subtitle}>
            {record.storeName || record.storeId} ·{" "}
            {formatDateTime(record.verifiedAt)}
          </Text>
        </Card>
      ))}
    </>
  );
}
