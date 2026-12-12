import { useEffect, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { ErrorBanner } from "../../components/ui";
import {
  ApiError,
  api,
  errorMessage,
  type EventItem,
  type BookingItem,
} from "../../lib/api-client";
import { artwork, when, formatMoney } from "../../lib/format";
import { cache, catalogue } from "../../lib/queries";
import { EventDetails } from "../../components/EventDetails";
import { ShareEvent } from "../../components/ShareEvent";

interface BookingDialogProps {
  event: EventItem;
  initialCount?: number;
  onClose(): void;
  onBooked(ticket: BookingItem): void;
  onLogin?(count: number): void;
}
export function BookingDialog({
  event,
  initialCount = 1,
  onClose,
  onBooked,
  onLogin,
}: BookingDialogProps) {
  const [count, setCount] = useState(Math.min(initialCount, event.seatsAvailable));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal?.();
    return () => dialog.close?.();
  }, []);
  const confirm = async () => {
    if (onLogin) return onLogin(count);
    setBusy(true);
    setError(null);
    try {
      const ticket = await api.book(event.id, count);
      if (ref.current) onBooked(ticket);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        void cache.invalidateQueries({ queryKey: catalogue.queryKey });
      }
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  const valid =
    count > 0 && count <= event.seatsAvailable && Date.parse(event.startsAt) > Date.now();
  return (
    <dialog
      ref={ref}
      aria-labelledby="title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose();
      }}
    >
      <div className="checkout">
        <img className="cover" src={artwork(event.name, event.category)} alt="" />
        <button className="like" aria-label="Close" disabled={busy} onClick={onClose}>
          <X size={20} />
        </button>
        <div className="pad">
          <h2 id="title">{event.name}</h2>
          <p>{when(event.startsAt)}</p>
          <p>{event.venue}</p>
          <div className="line">
            <div>
              <b>Tickets</b>
              <p>{event.seatsAvailable} seats left</p>
            </div>
            <div className="counter">
              <button
                aria-label="Decrease tickets"
                disabled={busy || count <= 1}
                onClick={() => setCount(count - 1)}
              >
                <Minus />
              </button>
              <b key={count}>{count}</b>
              <button
                aria-label="Increase tickets"
                disabled={busy || count >= event.seatsAvailable}
                onClick={() => setCount(count + 1)}
              >
                <Plus />
              </button>
            </div>
          </div>
          <div className="line" aria-live="polite">
            Total <b>{formatMoney(event.priceCents * count)}</b>
          </div>
          <ErrorBanner error={error} />
          <div className="actions">
            <button className="solid" disabled={!valid || busy} onClick={confirm}>
              {busy ? (
                <>
                  <i />
                  Booking…
                </>
              ) : !event.seatsAvailable ? (
                "Sold out"
              ) : !valid ? (
                "Unavailable"
              ) : onLogin ? (
                "Log in to book"
              ) : (
                "Confirm booking"
              )}
            </button>
            <ShareEvent name={event.name} id={event.id} />
          </div>
          <EventDetails event={event} />
        </div>
      </div>
    </dialog>
  );
}
