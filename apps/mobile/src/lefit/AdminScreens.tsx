import { useState } from "react";
import { Alert, Text, View } from "react-native";
import type { VerifyPassResponse } from "@app/api/lefit/access/v1/access_pb.ts";
import { OrderStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  accessDenialReasonLabel,
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  sessionIsCancellable,
} from "@app/lefit-core";
import type { MobileShellContext } from "../shell/types";
import { Button, Card, Choice, Empty, Field } from "../shell/ui";
import { useMobileLeFit, useMobileLeFitState } from "./context";

export function Operations({ locale, styles, t }: MobileShellContext) {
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

  const [editingStore, setEditingStore] = useState<{
    id: string;
    name: string;
    address: string;
  } | null>(null);
  const [editingCourse, setEditingCourse] = useState<{
    id: string;
    name: string;
    description: string;
    coachName: string;
    coachBio: string;
  } | null>(null);
  const [editingProduct, setEditingProduct] = useState<{
    id: string;
    name: string;
    priceYuan: string;
    active: boolean;
  } | null>(null);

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
          label={t("startsInHours")}
          value={startsInHours}
          onChangeText={setStartsInHours}
          keyboardType="number-pad"
          styles={styles}
        />
        <Field
          label={t("durationMinutes")}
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

      {state.catalog.stores.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>{t("stores")}</Text>
          {state.catalog.stores.map((store) => (
            <Card key={store.id} styles={styles}>
              {editingStore?.id === store.id ? (
                <>
                  <Field
                    label={t("storeName")}
                    value={editingStore.name}
                    onChangeText={(name) =>
                      setEditingStore({ ...editingStore, name })
                    }
                    styles={styles}
                  />
                  <Field
                    label={t("address")}
                    value={editingStore.address}
                    onChangeText={(addr) =>
                      setEditingStore({ ...editingStore, address: addr })
                    }
                    styles={styles}
                  />
                  <Button
                    label={t("save")}
                    disabled={state.pending}
                    onPress={() => {
                      const draft = editingStore;
                      void lefit
                        .updateStore(draft.id, draft.name, draft.address)
                        .then(() => setEditingStore(null))
                        .catch(() => undefined);
                    }}
                    styles={styles}
                  />
                  <Button
                    secondary
                    label={t("cancel")}
                    onPress={() => setEditingStore(null)}
                    styles={styles}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.cardTitle}>{store.name}</Text>
                  <Text style={styles.subtitle}>{store.address}</Text>
                  <Button
                    secondary
                    label={t("edit")}
                    disabled={state.pending}
                    onPress={() =>
                      setEditingStore({
                        id: store.id,
                        name: store.name,
                        address: store.address,
                      })
                    }
                    styles={styles}
                  />
                </>
              )}
            </Card>
          ))}
        </>
      )}

      {state.catalog.courses.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>{t("courses")}</Text>
          {state.catalog.courses.map((course) => (
            <Card key={course.id} styles={styles}>
              {editingCourse?.id === course.id ? (
                <>
                  <Field
                    label={t("courseName")}
                    value={editingCourse.name}
                    onChangeText={(name) =>
                      setEditingCourse({ ...editingCourse, name })
                    }
                    styles={styles}
                  />
                  <Field
                    label={t("description")}
                    value={editingCourse.description}
                    onChangeText={(desc) =>
                      setEditingCourse({ ...editingCourse, description: desc })
                    }
                    styles={styles}
                  />
                  <Field
                    label={t("coachName")}
                    value={editingCourse.coachName}
                    onChangeText={(coach) =>
                      setEditingCourse({ ...editingCourse, coachName: coach })
                    }
                    styles={styles}
                  />
                  <Field
                    label={t("coachBio")}
                    value={editingCourse.coachBio}
                    onChangeText={(bio) =>
                      setEditingCourse({ ...editingCourse, coachBio: bio })
                    }
                    styles={styles}
                  />
                  <Button
                    label={t("save")}
                    disabled={state.pending}
                    onPress={() => {
                      const draft = editingCourse;
                      void lefit
                        .updateCourse(
                          draft.id,
                          draft.name,
                          draft.description,
                          draft.coachName,
                          draft.coachBio,
                        )
                        .then(() => setEditingCourse(null))
                        .catch(() => undefined);
                    }}
                    styles={styles}
                  />
                  <Button
                    secondary
                    label={t("cancel")}
                    onPress={() => setEditingCourse(null)}
                    styles={styles}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.cardTitle}>{course.name}</Text>
                  <Text style={styles.subtitle}>
                    {course.coachName} · {course.description}
                  </Text>
                  <Button
                    secondary
                    label={t("edit")}
                    disabled={state.pending}
                    onPress={() =>
                      setEditingCourse({
                        id: course.id,
                        name: course.name,
                        description: course.description,
                        coachName: course.coachName,
                        coachBio: course.coachBio,
                      })
                    }
                    styles={styles}
                  />
                </>
              )}
            </Card>
          ))}
        </>
      )}

      {state.catalog.products.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>{t("products")}</Text>
          {state.catalog.products.map((product) => (
            <Card key={product.id} styles={styles}>
              {editingProduct?.id === product.id ? (
                <>
                  <Field
                    label={t("productName")}
                    value={editingProduct.name}
                    onChangeText={(name) =>
                      setEditingProduct({ ...editingProduct, name })
                    }
                    styles={styles}
                  />
                  <Field
                    label={t("price")}
                    value={editingProduct.priceYuan}
                    onChangeText={(price) =>
                      setEditingProduct({ ...editingProduct, priceYuan: price })
                    }
                    keyboardType="decimal-pad"
                    styles={styles}
                  />
                  <View style={styles.choices}>
                    <Choice
                      label={t("activeProduct")}
                      active={editingProduct.active}
                      onPress={() =>
                        setEditingProduct({ ...editingProduct, active: true })
                      }
                      styles={styles}
                    />
                    <Choice
                      label={t("inactive")}
                      active={!editingProduct.active}
                      onPress={() =>
                        setEditingProduct({ ...editingProduct, active: false })
                      }
                      styles={styles}
                    />
                  </View>
                  <Button
                    label={t("save")}
                    disabled={state.pending}
                    onPress={() => {
                      const draft = editingProduct;
                      void lefit
                        .updateProduct(
                          draft.id,
                          draft.name,
                          Math.round(Number(draft.priceYuan) * 100),
                          draft.active,
                        )
                        .then(() => setEditingProduct(null))
                        .catch(() => undefined);
                    }}
                    styles={styles}
                  />
                  <Button
                    secondary
                    label={t("cancel")}
                    onPress={() => setEditingProduct(null)}
                    styles={styles}
                  />
                </>
              ) : (
                <>
                  <View style={styles.row}>
                    <Text style={styles.cardTitle}>{product.name}</Text>
                    <Text
                      style={product.active ? styles.success : styles.danger}
                    >
                      {product.active ? t("activeProduct") : t("inactive")}
                    </Text>
                  </View>
                  <Text style={styles.subtitle}>
                    {product.storeName} · {formatMoney(product.priceCents)} ·{" "}
                    {product.durationDays}
                    {t("daysUnit")}
                  </Text>
                  <Button
                    secondary
                    label={t("edit")}
                    disabled={state.pending}
                    onPress={() =>
                      setEditingProduct({
                        id: product.id,
                        name: product.name,
                        priceYuan: (Number(product.priceCents) / 100).toFixed(
                          2,
                        ),
                        active: product.active,
                      })
                    }
                    styles={styles}
                  />
                </>
              )}
            </Card>
          ))}
        </>
      )}

      <Text style={styles.sectionTitle}>{t("sessions")}</Text>
      {state.catalog.sessions.length === 0 ? (
        <Empty label={t("noSessions")} styles={styles} />
      ) : (
        state.catalog.sessions.map((session) => (
          <Card key={session.id} styles={styles}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{session.courseName}</Text>
              <Text style={session.cancelledAt ? styles.danger : styles.badge}>
                {session.cancelledAt
                  ? t("cancelled")
                  : `${session.bookedCount}/${session.capacity}`}
              </Text>
            </View>
            <Text style={styles.subtitle}>
              {session.storeName} · {formatDateTime(session.startsAt, locale)}
            </Text>
            {sessionIsCancellable(session) && (
              <Button
                secondary
                label={t("cancel")}
                disabled={state.pending}
                onPress={() => {
                  void lefit.cancelSession(session.id).catch(() => undefined);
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
          {order.refundOwedDays > 0 && (
            <Text style={styles.danger}>
              {t("owedDays")}: {order.refundOwedDays}
              {t("daysUnit")}
            </Text>
          )}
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

export function AccessControl({ locale, styles, t }: MobileShellContext) {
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
          disabled={state.pending}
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
            {formatDateTime(record.verifiedAt, locale)}
          </Text>
        </Card>
      ))}
    </>
  );
}
