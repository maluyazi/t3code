import { BookingStatus } from "@app/api/lefit/booking/v1/booking_pb.ts";
import { useApp, useLeFitState } from "../state";
import { bookingStatus, date } from "./format";

export function Bookings() {
  const { lefit, notices, t } = useApp();
  const state = useLeFitState();
  async function cancel(id: string) {
    await lefit.cancelBooking(id);
    notices.push(t("cancelled"), t("bookings"));
  }
  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("bookings")}</h2>
          <p>Cancelled and completed bookings remain available as history.</p>
        </div>
      </div>
      {state.bookings.length === 0 ? (
        <div className="empty-state">
          ✓<p>{t("noBookings")}</p>
        </div>
      ) : (
        <div className="data-list">
          {state.bookings.map((booking) => (
            <article className="data-row" key={booking.id}>
              <div className="data-primary">
                <strong>{booking.courseName}</strong>
                <span>
                  {booking.storeName} · {booking.coachName}
                </span>
              </div>
              <div>
                <strong>{date(booking.startsAt)}</strong>
                {booking.cancellationReason && (
                  <span className="muted">{booking.cancellationReason}</span>
                )}
              </div>
              <span
                className={`badge ${booking.status === BookingStatus.CANCELLED ? "danger" : "success"}`}
              >
                {bookingStatus(booking, t)}
              </span>
              {booking.status === BookingStatus.BOOKED && (
                <button
                  className="button ghost"
                  disabled={state.pending}
                  onClick={() => void cancel(booking.id)}
                >
                  {t("cancel")}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
