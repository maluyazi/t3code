import { useEffect, useState } from "react";
import { CardStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import {
  formatDateTime,
  formatMoney,
  sessionIsBookable,
} from "@app/lefit-core";
import { useApp } from "../state";
import { useLeFit, useLeFitState } from "./context";

export function Discover() {
  const { notices, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();
  const [storeId, setStoreId] = useState("");

  useEffect(() => {
    if (!storeId && state.catalog.stores[0]) {
      setStoreId(state.catalog.stores[0].id);
    }
  }, [state.catalog.stores, storeId]);

  const sessions = state.catalog.sessions.filter(
    (session) => !storeId || session.storeId === storeId,
  );

  async function book(sessionId: string) {
    await lefit.book(sessionId);
    notices.push(t("booked"), t("bookings"));
  }

  return (
    <>
      <div className="toolbar">
        <select
          aria-label={t("selectStore")}
          value={storeId}
          onChange={(event) => setStoreId(event.target.value)}
        >
          <option value="">{t("selectStore")}</option>
          {state.catalog.stores.map((store) => (
            <option key={store.id} value={store.id}>
              {store.name} · {store.address}
            </option>
          ))}
        </select>
        <span className="muted">{sessions.length}</span>
      </div>
      {sessions.length === 0 ? (
        <section className="card empty-state">
          ◫<p>{t("noSessions")}</p>
        </section>
      ) : (
        <div className="session-grid">
          {sessions.map((session) => {
            const card = state.member.cards.find(
              (item) =>
                item.storeId === session.storeId &&
                item.status === CardStatus.ACTIVE,
            );
            return (
              <article className="card session-card" key={session.id}>
                <div className="session-time">
                  <strong>{formatDateTime(session.startsAt)}</strong>
                  <span>{formatDateTime(session.endsAt)}</span>
                </div>
                <div className="session-body">
                  <div className="section-heading">
                    <div>
                      <h2>{session.courseName}</h2>
                      <p>
                        {session.storeName} · {session.coachName}
                      </p>
                    </div>
                    <span
                      className={`badge ${session.cancelledAt ? "danger" : "success"}`}
                    >
                      {session.cancelledAt
                        ? t("cancelled")
                        : `${session.bookedCount}/${session.capacity}`}
                    </span>
                  </div>
                  <div className="session-footer">
                    <span>{card ? t("active") : t("buyMembership")}</span>
                    <button
                      className="button primary"
                      disabled={!sessionIsBookable(session) || state.pending}
                      onClick={() => void book(session.id)}
                    >
                      {session.bookedCount >= session.capacity
                        ? t("full")
                        : t("book")}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {state.catalog.products.length > 0 && (
        <p className="subtle-note">
          {formatMoney(
            Math.min(
              ...state.catalog.products.map((product) =>
                Number(product.priceCents),
              ),
            ),
          )}
        </p>
      )}
    </>
  );
}
