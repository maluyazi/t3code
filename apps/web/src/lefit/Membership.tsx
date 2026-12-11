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
import { useLeFit, useLeFitState } from "./context";

export function Membership() {
  const { notices, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();

  async function buy(productId: string) {
    await lefit.purchase(productId, "succeeded");
    notices.push(t("paid"), t("membership"));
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
                  {t("validUntil")} {formatDay(card.expiresAt)}
                </p>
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
                {product.storeName} · {product.durationDays}d
              </p>
              <button
                className="button primary"
                disabled={state.pending}
                onClick={() => void buy(product.id)}
              >
                {t("pay")} · {formatMoney(product.priceCents)}
              </button>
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
                    {formatDateTime(order.createdAt)}
                  </span>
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
                        disabled={state.pending}
                        onClick={() => void lefit.payPendingOrder(order.id)}
                      >
                        {t("pay")}
                      </button>
                      <button
                        className="button ghost"
                        disabled={state.pending}
                        onClick={() => void lefit.cancelOrder(order.id)}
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
