import { useState } from "react";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import {
  cardCoversTime,
  formatDateTime,
  sessionIsBookable,
} from "@app/lefit-core";
import { useApp } from "../state";
import { runSafe, useLeFit, useLeFitState } from "./context";

export function Discover() {
  const { notices, settings, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);

  const storeId =
    selectedStoreId !== null
      ? selectedStoreId
      : (state.catalog.stores[0]?.id ?? "");

  const sessions = state.catalog.sessions.filter(
    (session) => !storeId || session.storeId === storeId,
  );

  function book(sessionId: string) {
    runSafe(async () => {
      await lefit.book(sessionId);
      notices.push(t("booked"), t("bookings"));
    });
  }

  return (
    <>
      <div className="toolbar">
        <select
          aria-label={t("selectStore")}
          value={storeId}
          onChange={(event) => setSelectedStoreId(event.target.value)}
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
            const sessionStart = session.startsAt
              ? timestampDate(session.startsAt)
              : undefined;
            const covered = sessionStart
              ? state.member.cards.some(
                  (item) =>
                    item.storeId === session.storeId &&
                    cardCoversTime(item, sessionStart),
                )
              : false;
            return (
              <article className="card session-card" key={session.id}>
                <div className="session-time">
                  <strong>
                    {formatDateTime(session.startsAt, settings.locale)}
                  </strong>
                  <span>{formatDateTime(session.endsAt, settings.locale)}</span>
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
                    <span>{covered ? t("active") : t("buyMembership")}</span>
                    <button
                      className="button primary"
                      type="button"
                      disabled={!sessionIsBookable(session) || state.pending}
                      onClick={() => book(session.id)}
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
    </>
  );
}
