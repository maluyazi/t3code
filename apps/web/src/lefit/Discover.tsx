import { useEffect, useState } from "react";
import { useApp, useLeFitState } from "../state";
import { date, money, sessionIsBookable } from "./format";

export function Discover() {
  const { lefit, notices, t } = useApp();
  const state = useLeFitState();
  const [storeId, setStoreId] = useState("");
  useEffect(() => {
    if (!storeId && state.stores[0]) setStoreId(state.stores[0].id);
  }, [state.stores, storeId]);
  const sessions = state.sessions.filter(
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
          {state.stores.map((store) => (
            <option key={store.id} value={store.id}>
              {store.name} · {store.address}
            </option>
          ))}
        </select>
        <span className="muted">{sessions.length} sessions</span>
      </div>
      {sessions.length === 0 ? (
        <section className="card empty-state">
          ◫<p>{t("noSessions")}</p>
        </section>
      ) : (
        <div className="session-grid">
          {sessions.map((session) => {
            const card = state.cards.find(
              (card) => card.storeId === session.storeId && card.status === 1,
            );
            return (
              <article className="card session-card" key={session.id}>
                <div className="session-time">
                  <strong>{date(session.startsAt)}</strong>
                  <span>{date(session.endsAt)}</span>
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
                  <p className="session-description">
                    A focused studio class led by {session.coachName}. Arrive 10
                    minutes early with your dynamic entry pass.
                  </p>
                  <div className="session-footer">
                    <span>{card ? t("active") : t("buyMembership")}</span>
                    <button
                      className="button primary"
                      disabled={!sessionIsBookable(session) || state.pending}
                      onClick={() => void book(session.id)}
                    >
                      {session.bookedCount >= session.capacity
                        ? "Full"
                        : t("book")}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {state.products.length > 0 && (
        <p className="subtle-note">
          Memberships from{" "}
          {money(
            Math.min(
              ...state.products.map((product) => Number(product.priceCents)),
            ),
          )}{" "}
          · Fixed 30 days · One store
        </p>
      )}
    </>
  );
}
