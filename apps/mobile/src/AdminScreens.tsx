import { useState } from "react";
import { Alert, Text, View } from "react-native";
import type { LeFitController, LeFitState } from "@app/core";
import { OrderStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  Button,
  Card,
  Choice,
  Empty,
  Field,
  type Styles,
  type Translate,
} from "./ui";
import { formatDate, money, orderStatus } from "./format";

interface AdminProps {
  state: LeFitState;
  lefit: LeFitController;
  styles: Styles;
  t: Translate;
}

export function Operations({ state, lefit, styles, t }: AdminProps) {
  return (
    <>
      <StoreForm lefit={lefit} styles={styles} t={t} />
      <CourseForm lefit={lefit} styles={styles} t={t} />
      <SessionForm state={state} lefit={lefit} styles={styles} t={t} />
      <ProductForm state={state} lefit={lefit} styles={styles} t={t} />
    </>
  );
}

function StoreForm({ lefit, styles, t }: Omit<AdminProps, "state">) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  return (
    <Card styles={styles}>
      <Text style={styles.sectionTitle}>{t("createStore")}</Text>
      <Field
        label={t("storeName")}
        value={name}
        onChangeText={setName}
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
        onPress={() => {
          void lefit
            .createStore(name, address)
            .then(() => {
              setName("");
              setAddress("");
            })
            .catch(() => undefined);
        }}
        styles={styles}
      />
    </Card>
  );
}
function CourseForm({ lefit, styles, t }: Omit<AdminProps, "state">) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [coachName, setCoachName] = useState("");
  const [coachBio, setCoachBio] = useState("");
  return (
    <Card styles={styles}>
      <Text style={styles.sectionTitle}>{t("createCourse")}</Text>
      <Field
        label={t("courseName")}
        value={name}
        onChangeText={setName}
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
        onPress={() => {
          void lefit
            .createCourse(name, description, coachName, coachBio)
            .then(() => {
              setName("");
              setDescription("");
              setCoachName("");
              setCoachBio("");
            })
            .catch(() => undefined);
        }}
        styles={styles}
      />
    </Card>
  );
}
function SessionForm({ state, lefit, styles, t }: AdminProps) {
  const [storeId, setStoreId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [startsInHours, setStartsInHours] = useState("24");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [capacity, setCapacity] = useState("10");
  const selectedStore = storeId || state.stores[0]?.id || "";
  const selectedCourse = courseId || state.courses[0]?.id || "";
  const create = () => {
    const startsAt = new Date(Date.now() + Number(startsInHours) * 3_600_000);
    const endsAt = new Date(
      startsAt.getTime() + Number(durationMinutes) * 60_000,
    );
    void lefit
      .createSession(
        selectedCourse,
        selectedStore,
        startsAt,
        endsAt,
        Number(capacity),
      )
      .catch(() => undefined);
  };
  return (
    <Card styles={styles}>
      <Text style={styles.sectionTitle}>{t("createSession")}</Text>
      <Text style={styles.label}>{t("selectStore")}</Text>
      <View style={styles.choices}>
        {state.stores.map((store) => (
          <Choice
            key={store.id}
            label={store.name}
            active={selectedStore === store.id}
            onPress={() => setStoreId(store.id)}
            styles={styles}
          />
        ))}
      </View>
      <Text style={styles.label}>{t("courseName")}</Text>
      <View style={styles.choices}>
        {state.courses.map((course) => (
          <Choice
            key={course.id}
            label={course.name}
            active={selectedCourse === course.id}
            onPress={() => setCourseId(course.id)}
            styles={styles}
          />
        ))}
      </View>
      <Field
        label="Starts in hours"
        value={startsInHours}
        onChangeText={setStartsInHours}
        keyboardType="numeric"
        styles={styles}
      />
      <Field
        label="Duration in minutes"
        value={durationMinutes}
        onChangeText={setDurationMinutes}
        keyboardType="numeric"
        styles={styles}
      />
      <Field
        label={t("capacity")}
        value={capacity}
        onChangeText={setCapacity}
        keyboardType="numeric"
        styles={styles}
      />
      <Button label={t("create")} onPress={create} styles={styles} />
    </Card>
  );
}
function ProductForm({ state, lefit, styles, t }: AdminProps) {
  const [storeId, setStoreId] = useState("");
  const [name, setName] = useState("30-Day Studio Pass");
  const [price, setPrice] = useState("199");
  const selectedStore = storeId || state.stores[0]?.id || "";
  return (
    <Card styles={styles}>
      <Text style={styles.sectionTitle}>{t("createProduct")}</Text>
      <View style={styles.choices}>
        {state.stores.map((store) => (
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
        label={t("productName")}
        value={name}
        onChangeText={setName}
        styles={styles}
      />
      <Field
        label={t("price")}
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        styles={styles}
      />
      <Text style={styles.subtitle}>Fixed 30 days · No auto-renewal</Text>
      <Button
        label={t("create")}
        onPress={() => {
          void lefit
            .createProduct(selectedStore, name, Math.round(Number(price) * 100))
            .catch(() => undefined);
        }}
        styles={styles}
      />
    </Card>
  );
}

export function Orders({ state, lefit, styles, t }: AdminProps) {
  if (state.orders.length === 0)
    return <Empty label={t("noOrders")} styles={styles} />;
  const refund = (id: string) =>
    Alert.alert(
      t("refund"),
      "Terminate this membership and cancel future bookings?",
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("refund"),
          style: "destructive",
          onPress: () => {
            void lefit.refund(id).catch(() => undefined);
          },
        },
      ],
    );
  return (
    <>
      {state.orders.map((order) => (
        <Card key={order.id} styles={styles}>
          <View style={styles.row}>
            <Text style={styles.cardTitle}>{order.productName}</Text>
            <Text style={styles.badge}>{orderStatus(order.status, t)}</Text>
          </View>
          <Text style={styles.subtitle}>
            {order.storeName} · {order.accountId}
          </Text>
          <Text style={styles.price}>{money(order.priceCents)}</Text>
          {order.status === OrderStatus.PAID && (
            <Button
              secondary
              label={t("refund")}
              onPress={() => refund(order.id)}
              styles={styles}
            />
          )}
        </Card>
      ))}
    </>
  );
}

export function AccessControl({ state, lefit, styles, t }: AdminProps) {
  const [storeId, setStoreId] = useState("");
  const [token, setToken] = useState("");
  const [result, setResult] = useState<{ allowed: boolean; reason: string }>();
  const selectedStore = storeId || state.stores[0]?.id || "";
  const verify = async () => {
    try {
      const response = await lefit.verifyPass(
        token,
        selectedStore,
        "Mobile front-desk simulator",
      );
      setResult({ allowed: response.allowed, reason: response.reason });
      setToken("");
      await lefit.refresh();
    } catch {
      /* Controller displays transport and validation errors on refresh. */
    }
  };
  return (
    <>
      <Card styles={styles}>
        <Text style={styles.sectionTitle}>{t("accessScanner")}</Text>
        <Text style={styles.subtitle}>{t("scanHint")}</Text>
        <View style={styles.choices}>
          {state.stores.map((store) => (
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
          multiline
          numberOfLines={4}
          autoCapitalize="none"
          styles={styles}
        />
        <Button
          label={t("verify")}
          onPress={() => void verify()}
          styles={styles}
        />
        {result && (
          <View style={styles.result}>
            <Text style={result.allowed ? styles.success : styles.danger}>
              {result.allowed ? t("allow") : t("deny")}
            </Text>
            <Text style={styles.subtitle}>{result.reason}</Text>
          </View>
        )}
      </Card>
      <Text style={styles.sectionTitle}>{t("accessRecords")}</Text>
      {state.records.map((record) => (
        <Card key={record.id} styles={styles}>
          <View style={styles.row}>
            <Text style={styles.cardTitle}>
              {record.accountName || "Unknown account"}
            </Text>
            <Text style={record.allowed ? styles.success : styles.danger}>
              {record.allowed ? t("allow") : t("deny")}
            </Text>
          </View>
          <Text style={styles.subtitle}>
            {record.storeName || record.storeId} · {record.reason}
          </Text>
          <Text style={styles.subtitle}>{formatDate(record.verifiedAt)}</Text>
        </Card>
      ))}
    </>
  );
}
