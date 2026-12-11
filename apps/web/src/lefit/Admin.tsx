import { useState, type FormEvent, type ReactNode } from "react";
import { OrderStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import { useApp, useLeFitState } from "../state";
import { date, inputDate, money, orderStatus } from "./format";

export function Operations() {
  const { t } = useApp();
  return (
    <div className="admin-grid">
      <FormCard title={t("createStore")}>
        <StoreForm />
      </FormCard>
      <FormCard title={t("createCourse")}>
        <CourseForm />
      </FormCard>
      <FormCard title={t("createSession")}>
        <SessionForm />
      </FormCard>
      <FormCard title={t("createProduct")}>
        <ProductForm />
      </FormCard>
      <SessionList />
    </div>
  );
}

function FormCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card admin-card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function StoreForm() {
  const { lefit, t } = useApp();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    await lefit.createStore(name, address);
    setName("");
    setAddress("");
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <label>
        {t("storeName")}
        <input
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label>
        {t("address")}
        <input
          required
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </label>
      <Submit />
    </form>
  );
}
function CourseForm() {
  const { lefit, t } = useApp();
  const [form, setForm] = useState({
    name: "",
    description: "",
    coachName: "",
    coachBio: "",
  });
  const update = (key: keyof typeof form, value: string) =>
    setForm({ ...form, [key]: value });
  async function submit(event: FormEvent) {
    event.preventDefault();
    await lefit.createCourse(
      form.name,
      form.description,
      form.coachName,
      form.coachBio,
    );
    setForm({ name: "", description: "", coachName: "", coachBio: "" });
  }
  return (
    <form
      aria-label={t("createCourse")}
      className="form-stack"
      onSubmit={submit}
    >
      <label>
        {t("courseName")}
        <input
          required
          value={form.name}
          onChange={(e) => update("name", e.target.value)}
        />
      </label>
      <label>
        {t("description")}
        <textarea
          required
          value={form.description}
          onChange={(e) => update("description", e.target.value)}
        />
      </label>
      <label>
        {t("coachName")}
        <input
          required
          value={form.coachName}
          onChange={(e) => update("coachName", e.target.value)}
        />
      </label>
      <label>
        {t("coachBio")}
        <textarea
          value={form.coachBio}
          onChange={(e) => update("coachBio", e.target.value)}
        />
      </label>
      <Submit />
    </form>
  );
}
function SessionForm() {
  const { lefit, t } = useApp();
  const state = useLeFitState();
  const [form, setForm] = useState(() => ({
    storeId: "",
    courseId: "",
    startsAt: inputDate(new Date(Date.now() + 86_400_000)),
    endsAt: inputDate(new Date(Date.now() + 90_000_000)),
    capacity: 10,
  }));
  const storeId = form.storeId || state.stores[0]?.id || "";
  const courseId = form.courseId || state.courses[0]?.id || "";
  async function submit(event: FormEvent) {
    event.preventDefault();
    await lefit.createSession(
      courseId,
      storeId,
      new Date(form.startsAt),
      new Date(form.endsAt),
      form.capacity,
    );
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <label>
        {t("selectStore")}
        <select
          required
          value={storeId}
          onChange={(e) => setForm({ ...form, storeId: e.target.value })}
        >
          {state.stores.map((store) => (
            <option key={store.id} value={store.id}>
              {store.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("courseName")}
        <select
          required
          value={courseId}
          onChange={(e) => setForm({ ...form, courseId: e.target.value })}
        >
          {state.courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.name}
            </option>
          ))}
        </select>
      </label>
      <div className="form-columns">
        <label>
          {t("startTime")}
          <input
            aria-label={t("startTime")}
            required
            type="datetime-local"
            value={form.startsAt}
            onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
          />
        </label>
        <label>
          {t("endTime")}
          <input
            aria-label={t("endTime")}
            required
            type="datetime-local"
            value={form.endsAt}
            onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
          />
        </label>
      </div>
      <label>
        {t("capacity")}
        <input
          required
          type="number"
          min={1}
          max={500}
          value={form.capacity}
          onChange={(e) =>
            setForm({ ...form, capacity: Number(e.target.value) })
          }
        />
      </label>
      <Submit />
    </form>
  );
}
function ProductForm() {
  const { lefit, t } = useApp();
  const state = useLeFitState();
  const [form, setForm] = useState({
    storeId: "",
    name: "30-Day Studio Pass",
    price: "199",
  });
  const storeId = form.storeId || state.stores[0]?.id || "";
  async function submit(event: FormEvent) {
    event.preventDefault();
    await lefit.createProduct(
      storeId,
      form.name,
      Math.round(Number(form.price) * 100),
    );
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <label>
        {t("selectStore")}
        <select
          value={storeId}
          onChange={(e) => setForm({ ...form, storeId: e.target.value })}
        >
          {state.stores.map((store) => (
            <option key={store.id} value={store.id}>
              {store.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("productName")}
        <input
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </label>
      <label>
        {t("price")}
        <input
          required
          type="number"
          min="0.01"
          step="0.01"
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
        />
      </label>
      <p className="hint">Fixed duration: 30 days. No auto-renewal.</p>
      <Submit />
    </form>
  );
}
function Submit() {
  const { t } = useApp();
  const state = useLeFitState();
  return (
    <button
      className="button primary self-start"
      disabled={state.pending}
      type="submit"
    >
      {t("create")}
    </button>
  );
}

function SessionList() {
  const { lefit, t } = useApp();
  const state = useLeFitState();
  return (
    <section className="card content-card admin-span">
      <div className="section-heading">
        <h2>{t("discover")}</h2>
      </div>
      <div className="data-list">
        {state.sessions.map((session) => (
          <article className="data-row" key={session.id}>
            <div className="data-primary">
              <strong>{session.courseName}</strong>
              <span>
                {session.storeName} · {session.coachName}
              </span>
            </div>
            <span>{date(session.startsAt)}</span>
            <span>
              {session.bookedCount}/{session.capacity}
            </span>
            {session.cancelledAt ? (
              <span className="badge danger">{t("cancelled")}</span>
            ) : (
              <button
                className="button ghost"
                onClick={() => void lefit.cancelSession(session.id)}
              >
                {t("cancel")}
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

export function Orders() {
  const { lefit, t } = useApp();
  const state = useLeFitState();
  async function refund(id: string) {
    if (
      window.confirm(
        "Issue a full refund? This terminates the card and cancels future bookings.",
      )
    )
      await lefit.refund(id);
  }
  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("orders")}</h2>
          <p>
            Only full refunds are supported. Order snapshots never change after
            creation.
          </p>
        </div>
      </div>
      {state.orders.length === 0 ? (
        <div className="empty-state">
          <p>{t("noOrders")}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Account</th>
                <th>Store</th>
                <th>Amount</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {state.orders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <strong>{order.productName}</strong>
                    <small>{date(order.createdAt)}</small>
                  </td>
                  <td>{order.accountId}</td>
                  <td>{order.storeName}</td>
                  <td>{money(order.priceCents)}</td>
                  <td>
                    <span className="badge success">
                      {orderStatus(order, t)}
                    </span>
                  </td>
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
        </div>
      )}
    </section>
  );
}

export function AccessControl() {
  const { lefit, t } = useApp();
  const state = useLeFitState();
  const [storeId, setStoreId] = useState("");
  const [token, setToken] = useState("");
  const [result, setResult] = useState<{ allowed: boolean; reason: string }>();
  const selectedStore = storeId || state.stores[0]?.id || "";
  async function verify(event: FormEvent) {
    event.preventDefault();
    const response = await lefit.verifyPass(
      token,
      selectedStore,
      "Web front-desk simulator",
    );
    setResult({ allowed: response.allowed, reason: response.reason });
    setToken("");
    await lefit.refresh();
  }
  return (
    <div className="stack-layout">
      <section className="card content-card">
        <div className="section-heading">
          <div>
            <h2>{t("accessScanner")}</h2>
            <p>{t("scanHint")}</p>
          </div>
        </div>
        <form className="form-stack" onSubmit={verify}>
          <label>
            {t("selectStore")}
            <select
              value={selectedStore}
              onChange={(e) => setStoreId(e.target.value)}
            >
              {state.stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("currentPass")}
            <textarea
              required
              rows={5}
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          <button className="button primary self-start" type="submit">
            {t("verify")}
          </button>
        </form>
        {result && (
          <div
            className={`verification-result ${result.allowed ? "allowed" : "denied"}`}
            role="status"
          >
            <strong>{result.allowed ? t("allow") : t("deny")}</strong>
            <span>{result.reason}</span>
          </div>
        )}
      </section>
      <section className="card content-card">
        <div className="section-heading">
          <h2>{t("accessRecords")}</h2>
        </div>
        <div className="data-list">
          {state.records.map((record) => (
            <article className="data-row" key={record.id}>
              <span
                className={`access-dot ${record.allowed ? "allowed" : "denied"}`}
              />
              <div className="data-primary">
                <strong>{record.accountName || "Unknown account"}</strong>
                <span>
                  {record.storeName || record.storeId} · {record.deviceName}
                </span>
              </div>
              <span>{record.reason}</span>
              <time>{date(record.verifiedAt)}</time>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
