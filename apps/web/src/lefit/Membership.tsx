import {
  CardStatus,
  OrderStatus,
} from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  cardStatusLabel,
  formatDateTime,
  formatDay,
  formatMoney,
  orderStatusLabel,
} from "@app/lefit-core";
import { useApp } from "../state";
import { runSafe, useLeFit, useLeFitState } from "./context";

export function Membership() {
  const { notices, settings, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();

  function buy(productId: string, outcome: "succeeded" | "failed") {
    runSafe(async () => {
      const order = await lefit.purchase(productId, outcome);
      if (order.status === OrderStatus.PAID) {
        notices.push(t("paid"), t("membership"));
      } else {
        notices.push(t("pending"), t("paymentFailedPending"));
      }
    });
  }

  function payPending(orderId: string, outcome: "succeeded" | "failed") {
    runSafe(async () => {
      const order = await lefit.payPendingOrder(orderId, outcome);
      if (order.status === OrderStatus.PAID) {
        notices.push(t("paid"), order.productName);
      } else {
        notices.push(t("pending"), t("paymentFailedPending"));
      }
    });
  }

  return (
    <div className="stack">
      <section className="card content-card">
        <div className="section-heading">
          <h2>{t("membership")}</h2>
        </div>
        {state.member.cards.length === 0 ? (
          <div className="empty-state">
            ▭<p>{t("buyMembership")}</p>
          </div>
        ) : (
          <div className="card-grid">
            {state.member.cards.map((card) => (
              <article className="membership-card" key={card.id}>
                <div className="section-heading">
                  <strong>{card.storeName}</strong>
                  <span
                    className={`badge ${card.status === CardStatus.ACTIVE ? "success" : "danger"}`}
                  >
                    {cardStatusLabel(card.status, t)}
                  </span>
                </div>
                <p>
                  {t("validUntil")} {formatDay(card.expiresAt, settings.locale)}
                </p>
                {card.owedDays > 0 && (
                  <p>
                    {t("owedDays")}: {card.owedDays}
                    {t("daysUnit")}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card content-card">
        <div className="section-heading">
          <h2>{t("buyMembership")}</h2>
        </div>
        <div className="card-grid">
          {state.catalog.products.map((product) => (
            <article className="card product-card" key={product.id}>
              <strong>{product.name}</strong>
              <p>
                {product.storeName} · {product.durationDays}
                {t("daysUnit")}
              </p>
              <div className="button-group">
                <button
                  className="button primary"
                  type="button"
                  disabled={state.pending}
                  onClick={() => buy(product.id, "succeeded")}
                >
                  {t("pay")} · {formatMoney(product.priceCents)}
                </button>
                <button
                  className="button ghost"
                  type="button"
                  disabled={state.pending}
                  onClick={() => buy(product.id, "failed")}
                >
                  {t("simulateFailure")}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="card content-card">
        <div className="section-heading">
          <h2>{t("orders")}</h2>
        </div>
        {state.member.orders.length === 0 ? (
          <div className="empty-state">
            <p>{t("noOrders")}</p>
          </div>
        ) : (
          <div className="data-list">
            {state.member.orders.map((order) => (
              <article className="data-row" key={order.id}>
                <div className="data-primary">
                  <strong>{order.productName}</strong>
                  <span>
                    {order.storeName} · {formatMoney(order.priceCents)} ·{" "}
                    {formatDateTime(order.createdAt, settings.locale)}
                  </span>
                  {order.refundOwedDays > 0 && (
                    <small>
                      {t("owedDays")}: {order.refundOwedDays}
                      {t("daysUnit")}
                    </small>
                  )}
                </div>
                <div className="data-actions">
                  <span
                    className={`badge ${order.status === OrderStatus.PAID ? "success" : "danger"}`}
                  >
                    {orderStatusLabel(order.status, t)}
                  </span>
                  {order.status === OrderStatus.PENDING && (
                    <>
                      <button
                        className="button primary"
                        type="button"
                        disabled={state.pending}
                        onClick={() => payPending(order.id, "succeeded")}
                      >
                        {t("pay")}
                      </button>
                      <button
                        className="button ghost"
                        type="button"
                        disabled={state.pending}
                        onClick={() => payPending(order.id, "failed")}
                      >
                        {t("simulateFailure")}
                      </button>
                      <button
                        className="button ghost"
                        type="button"
                        disabled={state.pending}
                        onClick={() =>
                          runSafe(async () => {
                            await lefit.cancelOrder(order.id);
                            notices.push(t("cancelled"), order.productName);
                          })
                        }
                      >
                        {t("cancel")}
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
