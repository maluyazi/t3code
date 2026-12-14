import { BookingStatus } from "@app/api/lefit/booking/v1/booking_pb.ts";
import {
  bookingIsCancellable,
  bookingStatusLabel,
  cancellationReasonLabel,
  formatDateTime,
} from "@app/lefit-core";
import { useApp } from "../state";
import { runSafe, useLeFit, useLeFitState } from "./context";

export function Bookings() {
  const { notices, settings, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();

  function cancel(id: string) {
    runSafe(async () => {
      await lefit.cancelBooking(id);
      notices.push(t("cancelled"), t("bookings"));
    });
  }

  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("bookings")}</h2>
        </div>
      </div>
      {state.member.bookings.length === 0 ? (
        <div className="empty-state">
          ✓<p>{t("noBookings")}</p>
        </div>
      ) : (
        <div className="data-list">
          {state.member.bookings.map((booking) => {
            const reasonText = cancellationReasonLabel(
              booking.cancellationReason,
              t,
            );
            return (
              <article className="data-row" key={booking.id}>
                <div className="data-primary">
                  <strong>{booking.courseName}</strong>
                  <span>
                    {booking.storeName} · {booking.coachName} ·{" "}
                    {formatDateTime(booking.startsAt, settings.locale)}
                  </span>
                  {reasonText && <small>{reasonText}</small>}
                </div>
                <div className="data-actions">
                  <span
                    className={`badge ${booking.status === BookingStatus.CANCELLED ? "danger" : "success"}`}
                  >
                    {bookingStatusLabel(booking.status, t)}
                  </span>
                  {bookingIsCancellable(booking) && (
                    <button
                      className="button ghost"
                      type="button"
                      disabled={state.pending}
                      onClick={() => cancel(booking.id)}
                    >
                      {t("cancel")}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
