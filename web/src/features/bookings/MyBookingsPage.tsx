import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  secondaryButtonClass,
} from "../../components/ui";
import {
  api,
  errorMessage,
  type BookingItem,
  type EventItem,
} from "../../lib/api-client";
import { formatDateTime, formatMoney } from "../../lib/format";
import { useAuth } from "../../lib/auth-store";

export function MyBookingsPage() {
  const auth = useAuth();
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [eventsById, setEventsById] = useState<Map<string, EventItem>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mine, events] = await Promise.all([
        api.myBookings(),
        api.listEvents().catch(() => [] as EventItem[]),
      ]);
      setBookings(mine);
      setEventsById(new Map(events.map((event) => [event.id, event])));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (auth.user) void load();
    else setLoading(false);
  }, [auth.user, load]);

  const cancel = async (bookingId: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await api.cancelBooking(bookingId);
      setConfirmingId(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (!auth.user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-neutral-600">Log in to see your bookings.</p>
        <Link className="mt-3 inline-block font-medium underline" to="/login">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-3xl font-bold tracking-tight">My bookings</h1>
      <div className="mt-6">
        <ErrorBanner error={error} />
      </div>
      {loading ? (
        <LoadingState label="Loading bookings…" />
      ) : bookings.length === 0 ? (
        <EmptyState>
          No bookings yet.{" "}
          <Link className="font-medium underline" to="/">
            Browse events
          </Link>
        </EmptyState>
      ) : (
        <div className="mt-6 space-y-4">
          {bookings.map((booking) => {
            const event = eventsById.get(booking.eventId);
            const confirmed = booking.status === "confirmed";
            return (
              <article
                className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"
                key={booking.id}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">
                      {event?.name ?? "Event"}
                    </h2>
                    <p className="text-sm text-neutral-500">
                      {event
                        ? `${formatDateTime(event.startsAt)} · ${event.venue}`
                        : `Booked ${formatDateTime(booking.createdAt)}`}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      confirmed
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-neutral-100 text-neutral-600"
                    }`}
                  >
                    {booking.status}
                  </span>
                </div>
                <p className="mt-3 text-sm text-neutral-600">
                  {booking.tickets} ticket{booking.tickets > 1 ? "s" : ""} ·{" "}
                  {formatMoney(booking.unitPriceCents)} each ·{" "}
                  <span className="font-semibold text-neutral-900">
                    {formatMoney(booking.totalCents)}
                  </span>
                </p>
                {confirmed ? (
                  <div className="mt-4 flex gap-2">
                    {confirmingId === booking.id ? (
                      <>
                        <button
                          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                          disabled={busyId === booking.id}
                          onClick={() => void cancel(booking.id)}
                          type="button"
                        >
                          Yes, cancel booking
                        </button>
                        <button
                          className={secondaryButtonClass}
                          onClick={() => setConfirmingId(null)}
                          type="button"
                        >
                          Keep it
                        </button>
                      </>
                    ) : (
                      <button
                        className={secondaryButtonClass}
                        onClick={() => setConfirmingId(booking.id)}
                        type="button"
                      >
                        Cancel booking
                      </button>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
      <p className="mt-6 text-xs text-neutral-400">
        Cancellations are confirmed by the server. If an event has already
        started, its bookings can no longer be cancelled.
      </p>
    </div>
  );
}
