import { OrderStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import { useApp, useLeFitState } from "../state";
import { cardStatus, date, fullDate, money, orderStatus } from "./format";

export function Membership() {
  const { lefit, notices, t } = useApp();
  const state = useLeFitState();
  async function purchase(productId: string) {
    await lefit.purchase(productId);
    notices.push(t("paid"), t("membership"));
  }
  return (
    <div className="stack-layout">
      <section>
        <div className="section-heading">
          <div>
            <h2>{t("membership")}</h2>
            <p>Single-store access. Every successful purchase adds 30 days.</p>
          </div>
        </div>
        {state.cards.length === 0 ? (
          <div className="card empty-state">
            <p>{t("buyMembership")}</p>
          </div>
        ) : (
          <div className="card-grid">
            {state.cards.map((card) => (
              <article className="card membership-card" key={card.id}>
                <span className="eyebrow">PACE MEMBERSHIP</span>
                <h2>{card.storeName}</h2>
                <div className="membership-validity">
                  <span>{t("validUntil")}</span>
                  <strong>{fullDate(card.expiresAt)}</strong>
                </div>
                <span
                  className={`badge ${card.status === 1 ? "success" : "danger"}`}
                >
                  {cardStatus(card.status, t)}
                </span>
              </article>
            ))}
          </div>
        )}
      </section>
      <section>
        <div className="section-heading">
          <div>
            <h2>{t("buyMembership")}</h2>
            <p>
              Mock payment is explicit in development. No automatic renewal.
            </p>
          </div>
        </div>
        <div className="product-grid">
          {state.products
            .filter((product) => product.active)
            .map((product) => (
              <article className="card product-card" key={product.id}>
                <span className="badge success">30 DAYS</span>
                <h3>{product.name}</h3>
                <p>{product.storeName}</p>
                <strong className="price">{money(product.priceCents)}</strong>
                <button
                  className="button primary wide"
                  disabled={state.pending}
                  onClick={() => void purchase(product.id)}
                >
                  {t("pay")} · {money(product.priceCents)}
                </button>
                <button
                  className="button text-button"
                  disabled={state.pending}
                  onClick={() => void lefit.purchase(product.id, "failed")}
                >
                  Simulate failed payment
                </button>
              </article>
            ))}
        </div>
      </section>
      <section className="card content-card">
        <div className="section-heading">
          <h2>{t("orders")}</h2>
        </div>
        {state.orders.length === 0 ? (
          <p className="muted">{t("noOrders")}</p>
        ) : (
          <div className="data-list">
            {state.orders.map((order) => (
              <article className="data-row" key={order.id}>
                <div className="data-primary">
                  <strong>{order.productName}</strong>
                  <span>
                    {order.storeName} · {date(order.createdAt)}
                  </span>
                </div>
                <strong>{money(order.priceCents)}</strong>
                <span className="badge success">{orderStatus(order, t)}</span>
                {order.status === OrderStatus.PENDING && (
                  <div className="button-group">
                    <button
                      className="button primary"
                      onClick={() => void lefit.pay(order.id)}
                    >
                      {t("pay")}
                    </button>
                    <button
                      className="button ghost"
                      onClick={() => void lefit.cancelOrder(order.id)}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
