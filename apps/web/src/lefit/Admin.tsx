import { useState, type FormEvent } from "react";
import type { VerifyPassResponse } from "@app/api/lefit/access/v1/access_pb.ts";
import { OrderStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  accessDenialReasonLabel,
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  toDateTimeLocalInput,
} from "@app/lefit-core";
import { useApp } from "../state";
import { useLeFit, useLeFitState } from "./context";

export function Operations() {
  const { notices, t } = useApp();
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

  const activeSessionStore =
    sessionStoreId || state.catalog.stores[0]?.id || "";
  const activeSessionCourse =
    sessionCourseId || state.catalog.courses[0]?.id || "";
  const activeProductStore =
    productStoreId || state.catalog.stores[0]?.id || "";

  async function submitStore(event: FormEvent) {
    event.preventDefault();
    await lefit.createStore(storeName, address);
    setStoreName("");
    setAddress("");
    notices.push(t("createStore"), storeName);
  }

  async function submitCourse(event: FormEvent) {
    event.preventDefault();
    await lefit.createCourse(courseName, description, coachName, coachBio);
    setCourseName("");
    setDescription("");
    setCoachName("");
    setCoachBio("");
    notices.push(t("createCourse"), courseName);
  }

  async function submitSession(event: FormEvent) {
    event.preventDefault();
    await lefit.createSession(
      activeSessionCourse,
      activeSessionStore,
      new Date(startsAt),
      new Date(endsAt),
      Number(capacity),
    );
    notices.push(t("createSession"), t("saved"));
  }

  async function submitProduct(event: FormEvent) {
    event.preventDefault();
    await lefit.createProduct(
      activeProductStore,
      productName,
      Math.round(Number(priceYuan) * 100),
    );
    setProductName("");
    notices.push(t("createProduct"), productName);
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

      <section className="card content-card admin-wide">
        <h2>{t("discover")}</h2>
        <div className="data-list">
          {state.catalog.sessions.map((session) => (
            <article className="data-row" key={session.id}>
              <div className="data-primary">
                <strong>{session.courseName}</strong>
                <span>
                  {session.storeName} · {formatDateTime(session.startsAt)} ·{" "}
                  {session.bookedCount}/{session.capacity}
                </span>
              </div>
              {!session.cancelledAt && (
                <button
                  className="button ghost"
                  disabled={state.pending}
                  onClick={() => void lefit.cancelSession(session.id)}
                >
                  {t("cancel")}
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

export function Orders() {
  const { t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();

  async function refund(orderId: string) {
    if (!window.confirm(t("confirmRefund"))) return;
    await lefit.refundOrder(orderId);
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
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("productName")}</th>
              <th>{t("storeName")}</th>
              <th>{t("price")}</th>
              <th>{t("orders")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {state.admin.orders.map((order) => (
              <tr key={order.id}>
                <td>{order.productName}</td>
                <td>{order.storeName}</td>
                <td>{formatMoney(order.priceCents)}</td>
                <td>{orderStatusLabel(order.status, t)}</td>
                <td>
                  {order.status === OrderStatus.PAID && (
                    <button
                      className="button ghost"
                      disabled={state.pending}
                      onClick={() => void refund(order.id)}
                    >
                      {t("refund")}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function AccessControl() {
  const { t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();
  const [storeId, setStoreId] = useState("");
  const [token, setToken] = useState("");
  const [deviceName, setDeviceName] = useState("Front Desk Scanner");
  const [result, setResult] = useState<VerifyPassResponse | null>(null);

  const selectedStore = storeId || state.catalog.stores[0]?.id || "";

  async function verify(event: FormEvent) {
    event.preventDefault();
    const res = await lefit.verifyPass(token.trim(), selectedStore, deviceName);
    setResult(res);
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
          Device
          <input
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            required
          />
        </label>
        <button className="button primary self-start" type="submit">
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
                  {record.deviceName} · {formatDateTime(record.verifiedAt)}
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
