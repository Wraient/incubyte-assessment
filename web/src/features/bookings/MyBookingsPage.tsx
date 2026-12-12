import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  MapPin,
  Printer,
} from "lucide-react";
import { EventDetails } from "../../components/EventDetails";
import { ShareEvent } from "../../components/ShareEvent";
import { EmptyState, ErrorBanner, LoadingState } from "../../components/ui";
import { api, errorMessage, type BookingItem } from "../../lib/api-client";
import { useAuth } from "../../lib/auth-store";
import { artwork, formatMoney, formatDateTime, when } from "../../lib/format";
import { catalogue, mine, updateTicket } from "../../lib/queries";

export function MyBookingsPage() {
  const { user } = useAuth(),
    { ticketId } = useParams(),
    location = useLocation();
  const {
    data = [],
    error,
    isPending,
    refetch,
  } = useQuery({
    ...mine(user?.id ?? ""),
    enabled: !!user,
    refetchOnMount: ticketId && location.state?.purchased ? false : true,
  });
  const { data: catalogueEvents = [] } = useQuery({
    ...catalogue,
    enabled: !!user,
    refetchOnMount: false,
  });
  if (!user)
    return (
      <Navigate replace to="/login" state={{ returnTo: location.pathname }} />
    );
  const selected = data.find((b) => b.id === ticketId);
  const fullEvent = selected
    ? catalogueEvents.find((e) => e.id === selected.eventId)
    : undefined;
  return (
    <section className="wallet wrap">
      {ticketId ? (
        <Link className="back" to="/my-bookings">
          <ArrowLeft size={18} />
          My tickets
        </Link>
      ) : (
        <h2>My tickets</h2>
      )}
      {error && (
        <>
          <ErrorBanner error={errorMessage(error)} />
          <button className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </>
      )}
      {isPending ? (
        <LoadingState label="Loading tickets…" />
      ) : selected ? (
        <Ticket
          key={selected.id}
          userId={user.id}
          booking={selected}
          event={fullEvent}
        />
      ) : ticketId || !data.length ? (
        !error && (
          <EmptyState>
            {ticketId ? "Ticket unavailable." : "No tickets yet."}{" "}
            <Link className="underline" to="/">
              Browse events
            </Link>
          </EmptyState>
        )
      ) : (
        data.map((b) => (
          <Link className="stub" key={b.id} to={"/my-bookings/" + b.id}>
            <img
              loading="lazy"
              decoding="async"
              src={artwork(b.event?.name ?? "")}
              alt=""
            />
            <div>
              <h3>{b.event?.name}</h3>
              <p>{b.event && when(b.event.startsAt)}</p>
              <p>{b.event?.venue}</p>
              <b>
                {b.status === "cancelled"
                  ? "Cancelled"
                  : b.tickets + " × " + formatMoney(b.unitPriceCents)}
              </b>
            </div>
            <ChevronRight />
          </Link>
        ))
      )}
    </section>
  );
}

function Ticket({
  booking: b,
  userId,
  event,
}: {
  booking: BookingItem;
  userId: string;
  event?: import("../../lib/api-client").EventItem;
}) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const location = useLocation();
  const [fresh, setFresh] = useState(
    !!location.state?.purchased && b.status === "confirmed",
  );
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => setFresh(false), 1700);
    return () => clearTimeout(timer);
  }, [fresh]);
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.cancelBooking(b.id);
      updateTicket(userId, { ...updated, event: b.event });
      setConfirm(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const show = b.event!;
  const valid = b.status === "confirmed";
  return (
    <div className={"ticketPage " + (fresh ? "fresh" : "")}>
      <div className="ticketCol">
        <article className="ticket">
          <img className="cover" src={artwork(show.name)} alt="" />
          <div className="pad">
            <div className={valid ? "confirmed" : "cancelled"} role="status">
              {valid ? (
                <>
                  <CheckCircle2 size={18} />
                  Booking confirmed
                </>
              ) : (
                "Booking cancelled"
              )}
            </div>
            <h2>{show.name}</h2>
            <div className="facts">
              <span>
                <CalendarDays />
                {formatDateTime(show.startsAt)}
              </span>
              <span>
                <MapPin />
                {show.venue}
              </span>
            </div>
          </div>
          <div className="perforation" />
          <div className="pad">
            <div className="line">
              <b>
                {b.tickets} ticket{b.tickets === 1 ? "" : "s"} ×{" "}
                {formatMoney(b.unitPriceCents)}
              </b>
              <b>{formatMoney(b.totalCents)}</b>
            </div>
            <p>Booking reference</p>
            <code>{b.id}</code>
          </div>
        </article>
        <div className="actions">
          <ShareEvent name={show.name} id={b.eventId} />
          {valid && (
            <button className="outlineBtn" onClick={() => window.print()}>
              <Printer size={17} />
              Print ticket
            </button>
          )}
        </div>
        <ErrorBanner error={error} />
        {valid &&
          Date.parse(show.startsAt) > Date.now() &&
          (confirm ? (
            <div className="actions">
              <button className="danger" disabled={busy} onClick={cancel}>
                {busy ? "Cancelling…" : "Yes, cancel booking"}
              </button>
              <button
                className="outlineBtn"
                disabled={busy}
                onClick={() => setConfirm(false)}
              >
                Keep tickets
              </button>
            </div>
          ) : (
            <button className="cancel" onClick={() => setConfirm(true)}>
              Cancel booking
            </button>
          ))}
      </div>
      {event && <EventDetails event={event} />}
    </div>
  );
}
