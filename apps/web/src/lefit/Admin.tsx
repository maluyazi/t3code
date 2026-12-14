import { useState, type FormEvent } from "react";
import type { VerifyPassResponse } from "@app/api/lefit/access/v1/access_pb.ts";
import type { Course, Store } from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  OrderStatus,
  type MembershipProduct,
} from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  accessDenialReasonLabel,
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  sessionIsCancellable,
  toDateTimeLocalInput,
} from "@app/lefit-core";
import { useApp } from "../state";
import { runSafe, useLeFit, useLeFitState } from "./context";

export function Operations() {
  const { notices, settings, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();

  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");

  const [courseName, setCourseName] = useState("");
  const [description, setDescription] = useState("");
  const [coachName, setCoachName] = useState("");
  const [coachBio, setCoachBio] = useState("");

  const [sessionStoreId, setSessionStoreId] = useState("");
  const [sessionCourseId, setSessionCourseId] = useState("");
  const [startsAt, setStartsAt] = useState(() =>
    toDateTimeLocalInput(new Date(Date.now() + 24 * 3_600_000)),
  );
  const [endsAt, setEndsAt] = useState(() =>
    toDateTimeLocalInput(new Date(Date.now() + 25 * 3_600_000)),
  );
  const [capacity, setCapacity] = useState("12");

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

  function submitStore(event: FormEvent) {
    event.preventDefault();
    const submittedName = storeName;
    runSafe(async () => {
      await lefit.createStore(storeName, address);
      setStoreName("");
      setAddress("");
      notices.push(t("createStore"), submittedName);
    });
  }

  function submitCourse(event: FormEvent) {
    event.preventDefault();
    const submittedName = courseName;
    runSafe(async () => {
      await lefit.createCourse(courseName, description, coachName, coachBio);
      setCourseName("");
      setDescription("");
      setCoachName("");
      setCoachBio("");
      notices.push(t("createCourse"), submittedName);
    });
  }

  function submitSession(event: FormEvent) {
    event.preventDefault();
    runSafe(async () => {
      await lefit.createSession(
        activeSessionCourse,
        activeSessionStore,
        new Date(startsAt),
        new Date(endsAt),
        Number(capacity),
      );
      notices.push(t("createSession"), t("saved"));
    });
  }

  function submitProduct(event: FormEvent) {
    event.preventDefault();
    const submittedName = productName;
    runSafe(async () => {
      await lefit.createProduct(
        activeProductStore,
        productName,
        Math.round(Number(priceYuan) * 100),
      );
      setProductName("");
      notices.push(t("createProduct"), submittedName);
    });
  }

  function startEditStore(store: Store) {
    setEditingStore({
      id: store.id,
      name: store.name,
      address: store.address,
    });
  }

  function saveStoreEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingStore) return;
    const draft = editingStore;
    runSafe(async () => {
      await lefit.updateStore(draft.id, draft.name, draft.address);
      setEditingStore(null);
      notices.push(t("saved"), draft.name);
    });
  }

  function startEditCourse(course: Course) {
    setEditingCourse({
      id: course.id,
      name: course.name,
      description: course.description,
      coachName: course.coachName,
      coachBio: course.coachBio,
    });
  }

  function saveCourseEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingCourse) return;
    const draft = editingCourse;
    runSafe(async () => {
      await lefit.updateCourse(
        draft.id,
        draft.name,
        draft.description,
        draft.coachName,
        draft.coachBio,
      );
      setEditingCourse(null);
      notices.push(t("saved"), draft.name);
    });
  }

  function startEditProduct(product: MembershipProduct) {
    setEditingProduct({
      id: product.id,
      name: product.name,
      priceYuan: (Number(product.priceCents) / 100).toFixed(2),
      active: product.active,
    });
  }

  function saveProductEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingProduct) return;
    const draft = editingProduct;
    runSafe(async () => {
      await lefit.updateProduct(
        draft.id,
        draft.name,
        Math.round(Number(draft.priceYuan) * 100),
        draft.active,
      );
      setEditingProduct(null);
      notices.push(t("saved"), draft.name);
    });
  }

  return (
    <div className="admin-grid">
      <form className="card content-card form-stack" onSubmit={submitStore}>
        <h2>{t("createStore")}</h2>
        <label>
          {t("storeName")}
          <input
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            required
          />
        </label>
        <label>
          {t("address")}
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            required
          />
        </label>
        <button
          className="button primary self-start"
          disabled={state.pending}
          type="submit"
        >
          {t("create")}
        </button>
      </form>

      <form className="card content-card form-stack" onSubmit={submitCourse}>
        <h2>{t("createCourse")}</h2>
        <label>
          {t("courseName")}
          <input
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            required
          />
        </label>
        <label>
          {t("description")}
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </label>
        <label>
          {t("coachName")}
          <input
            value={coachName}
            onChange={(e) => setCoachName(e.target.value)}
            required
          />
        </label>
        <label>
          {t("coachBio")}
          <input
            value={coachBio}
            onChange={(e) => setCoachBio(e.target.value)}
            required
          />
        </label>
        <button
          className="button primary self-start"
          disabled={state.pending}
          type="submit"
        >
          {t("create")}
        </button>
      </form>

      <form className="card content-card form-stack" onSubmit={submitSession}>
        <h2>{t("createSession")}</h2>
        <label>
          {t("selectStore")}
          <select
            value={activeSessionStore}
            onChange={(e) => setSessionStoreId(e.target.value)}
            required
          >
            {state.catalog.stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("courseName")}
          <select
            value={activeSessionCourse}
            onChange={(e) => setSessionCourseId(e.target.value)}
            required
          >
            {state.catalog.courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("startTime")}
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            required
          />
        </label>
        <label>
          {t("endTime")}
          <input
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            required
          />
        </label>
        <label>
          {t("capacity")}
          <input
            type="number"
            min={1}
            max={500}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            required
          />
        </label>
        <button
          className="button primary self-start"
          disabled={state.pending}
          type="submit"
        >
          {t("create")}
        </button>
      </form>

      <form className="card content-card form-stack" onSubmit={submitProduct}>
        <h2>{t("createProduct")}</h2>
        <label>
          {t("selectStore")}
          <select
            value={activeProductStore}
            onChange={(e) => setProductStoreId(e.target.value)}
            required
          >
            {state.catalog.stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("productName")}
          <input
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
            required
          />
        </label>
        <label>
          {t("price")}
          <input
            type="number"
            min={1}
            step="0.01"
            value={priceYuan}
            onChange={(e) => setPriceYuan(e.target.value)}
            required
          />
        </label>
        <button
          className="button primary self-start"
          disabled={state.pending}
          type="submit"
        >
          {t("create")}
        </button>
      </form>

      {state.catalog.stores.length > 0 && (
        <section className="card content-card admin-wide">
          <h2>{t("stores")}</h2>
          <div className="data-list">
            {state.catalog.stores.map((store) => (
              <article className="data-row" key={store.id}>
                {editingStore?.id === store.id ? (
                  <form className="inline-edit-form" onSubmit={saveStoreEdit}>
                    <div className="inline-edit-fields">
                      <label>
                        {t("storeName")}
                        <input
                          value={editingStore.name}
                          onChange={(e) =>
                            setEditingStore({
                              ...editingStore,
                              name: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("address")}
                        <input
                          value={editingStore.address}
                          onChange={(e) =>
                            setEditingStore({
                              ...editingStore,
                              address: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                    </div>
                    <div className="data-actions">
                      <button
                        className="button primary"
                        disabled={state.pending}
                        type="submit"
                      >
                        {t("save")}
                      </button>
                      <button
                        className="button ghost"
                        type="button"
                        onClick={() => setEditingStore(null)}
                      >
                        {t("cancel")}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="data-primary">
                      <strong>{store.name}</strong>
                      <span>{store.address}</span>
                    </div>
                    <button
                      className="button ghost"
                      type="button"
                      disabled={state.pending}
                      onClick={() => startEditStore(store)}
                    >
                      {t("edit")}
                    </button>
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {state.catalog.courses.length > 0 && (
        <section className="card content-card admin-wide">
          <h2>{t("courses")}</h2>
          <div className="data-list">
            {state.catalog.courses.map((course) => (
              <article className="data-row" key={course.id}>
                {editingCourse?.id === course.id ? (
                  <form className="inline-edit-form" onSubmit={saveCourseEdit}>
                    <div className="inline-edit-fields">
                      <label>
                        {t("courseName")}
                        <input
                          value={editingCourse.name}
                          onChange={(e) =>
                            setEditingCourse({
                              ...editingCourse,
                              name: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("description")}
                        <input
                          value={editingCourse.description}
                          onChange={(e) =>
                            setEditingCourse({
                              ...editingCourse,
                              description: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("coachName")}
                        <input
                          value={editingCourse.coachName}
                          onChange={(e) =>
                            setEditingCourse({
                              ...editingCourse,
                              coachName: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("coachBio")}
                        <input
                          value={editingCourse.coachBio}
                          onChange={(e) =>
                            setEditingCourse({
                              ...editingCourse,
                              coachBio: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                    </div>
                    <div className="data-actions">
                      <button
                        className="button primary"
                        disabled={state.pending}
                        type="submit"
                      >
                        {t("save")}
                      </button>
                      <button
                        className="button ghost"
                        type="button"
                        onClick={() => setEditingCourse(null)}
                      >
                        {t("cancel")}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="data-primary">
                      <strong>{course.name}</strong>
                      <span>
                        {course.coachName} · {course.description}
                      </span>
                    </div>
                    <button
                      className="button ghost"
                      type="button"
                      disabled={state.pending}
                      onClick={() => startEditCourse(course)}
                    >
                      {t("edit")}
                    </button>
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {state.catalog.products.length > 0 && (
        <section className="card content-card admin-wide">
          <h2>{t("products")}</h2>
          <div className="data-list">
            {state.catalog.products.map((product) => (
              <article className="data-row" key={product.id}>
                {editingProduct?.id === product.id ? (
                  <form className="inline-edit-form" onSubmit={saveProductEdit}>
                    <div className="inline-edit-fields">
                      <label>
                        {t("productName")}
                        <input
                          value={editingProduct.name}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              name: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("price")}
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          value={editingProduct.priceYuan}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              priceYuan: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                    </div>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={editingProduct.active}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            active: e.target.checked,
                          })
                        }
                      />
                      {t("activeProduct")}
                    </label>
                    <div className="data-actions">
                      <button
                        className="button primary"
                        disabled={state.pending}
                        type="submit"
                      >
                        {t("save")}
                      </button>
                      <button
                        className="button ghost"
                        type="button"
                        onClick={() => setEditingProduct(null)}
                      >
                        {t("cancel")}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="data-primary">
                      <strong>{product.name}</strong>
                      <span>
                        {product.storeName} · {formatMoney(product.priceCents)}{" "}
                        · {product.durationDays}
                        {t("daysUnit")}
                      </span>
                    </div>
                    <div className="data-actions">
                      <span
                        className={`badge ${product.active ? "success" : "danger"}`}
                      >
                        {product.active ? t("activeProduct") : t("inactive")}
                      </span>
                      <button
                        className="button ghost"
                        type="button"
                        disabled={state.pending}
                        onClick={() => startEditProduct(product)}
                      >
                        {t("edit")}
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="card content-card admin-wide">
        <h2>{t("sessions")}</h2>
        <div className="data-list">
          {state.catalog.sessions.map((session) => (
            <article className="data-row" key={session.id}>
              <div className="data-primary">
                <strong>{session.courseName}</strong>
                <span>
                  {session.storeName} ·{" "}
                  {formatDateTime(session.startsAt, settings.locale)} ·{" "}
                  {session.bookedCount}/{session.capacity}
                </span>
              </div>
              <div className="data-actions">
                {session.cancelledAt && (
                  <span className="badge danger">{t("cancelled")}</span>
                )}
                {sessionIsCancellable(session) && (
                  <button
                    className="button ghost"
                    type="button"
                    disabled={state.pending}
                    onClick={() =>
                      runSafe(async () => {
                        await lefit.cancelSession(session.id);
                        notices.push(t("cancelled"), session.courseName);
                      })
                    }
                  >
                    {t("cancel")}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

export function Orders() {
  const { notices, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();

  function refund(orderId: string) {
    if (!window.confirm(t("confirmRefund"))) return;
    runSafe(async () => {
      const refunded = await lefit.refundOrder(orderId);
      const detail =
        refunded.refundOwedDays > 0
          ? `${t("owedDays")}: ${refunded.refundOwedDays}${t("daysUnit")}`
          : refunded.productName;
      notices.push(t("refunded"), detail);
    });
  }

  return (
    <section className="card content-card">
      <div className="section-heading">
        <h2>{t("orders")}</h2>
      </div>
      {state.admin.orders.length === 0 ? (
        <div className="empty-state">
          <p>{t("noOrders")}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("productName")}</th>
                <th>{t("storeName")}</th>
                <th>{t("price")}</th>
                <th>{t("status")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {state.admin.orders.map((order) => (
                <tr key={order.id}>
                  <td>{order.productName}</td>
                  <td>{order.storeName}</td>
                  <td>{formatMoney(order.priceCents)}</td>
                  <td>
                    {orderStatusLabel(order.status, t)}
                    {order.refundOwedDays > 0 && (
                      <small className="muted">
                        {t("owedDays")}: {order.refundOwedDays}
                        {t("daysUnit")}
                      </small>
                    )}
                  </td>
                  <td>
                    {order.status === OrderStatus.PAID && (
                      <button
                        className="button ghost"
                        type="button"
                        disabled={state.pending}
                        onClick={() => refund(order.id)}
                      >
                        {t("refund")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AccessControl() {
  const { settings, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();
  const [storeId, setStoreId] = useState("");
  const [token, setToken] = useState("");
  const [deviceName, setDeviceName] = useState("Front Desk Scanner");
  const [result, setResult] = useState<VerifyPassResponse | null>(null);

  const selectedStore = storeId || state.catalog.stores[0]?.id || "";

  function verify(event: FormEvent) {
    event.preventDefault();
    runSafe(async () => {
      const res = await lefit.verifyPass(
        token.trim(),
        selectedStore,
        deviceName,
      );
      setResult(res);
    });
  }

  return (
    <div className="stack">
      <form className="card content-card form-stack" onSubmit={verify}>
        <h2>{t("accessScanner")}</h2>
        <p>{t("scanHint")}</p>
        <label>
          {t("selectStore")}
          <select
            value={selectedStore}
            onChange={(e) => setStoreId(e.target.value)}
          >
            {state.catalog.stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("currentPass")}
          <input
            value={token}
            onChange={(e) => setToken(e.target.value)}
            required
          />
        </label>
        <label>
          {t("device")}
          <input
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            required
          />
        </label>
        <button
          className="button primary self-start"
          disabled={state.pending}
          type="submit"
        >
          {t("verify")}
        </button>
        {result && (
          <p
            role="status"
            className={result.allowed ? "badge success" : "error"}
          >
            {result.allowed
              ? t("allow")
              : `${t("deny")} · ${accessDenialReasonLabel(result.denialReason, t)}`}
          </p>
        )}
      </form>

      <section className="card content-card">
        <h2>{t("accessRecords")}</h2>
        <div className="data-list">
          {state.admin.records.map((record) => (
            <article className="data-row" key={record.id}>
              <div className="data-primary">
                <strong>
                  {record.accountName || record.accountId || "—"} ·{" "}
                  {record.storeName || record.storeId}
                </strong>
                <span>
                  {record.deviceName} ·{" "}
                  {formatDateTime(record.verifiedAt, settings.locale)}
                </span>
              </div>
              <span
                className={`badge ${record.allowed ? "success" : "danger"}`}
              >
                {record.allowed
                  ? t("allow")
                  : accessDenialReasonLabel(record.denialReason, t) ||
                    t("deny")}
              </span>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
