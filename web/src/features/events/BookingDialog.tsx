import { useState } from "react";
import { ErrorBanner, primaryButtonClass, secondaryButtonClass } from "../../components/ui";
import { api, errorMessage, type EventItem } from "../../lib/api-client";
import { formatDateTime, formatMoney } from "../../lib/format";

interface BookingDialogProps {
  event: EventItem;
  onClose(): void;
  onBooked(): void;
}

export function BookingDialog({ event, onClose, onBooked }: BookingDialogProps) {
  const [tickets, setTickets] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.book(event.id, tickets);
      onBooked();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="text-xl font-bold">{event.name}</h2>
        <p className="mt-1 text-sm text-neutral-500">
          {formatDateTime(event.startsAt)} · {event.venue}
        </p>

        <div className="mt-5">
          <ErrorBanner error={error} />
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm font-medium">Tickets</span>
          <div className="flex items-center gap-3">
            <button
              aria-label="Decrease tickets"
              className={secondaryButtonClass}
              disabled={tickets <= 1}
              onClick={() => setTickets((value) => Math.max(1, value - 1))}
              type="button"
            >
              −
            </button>
            <span className="w-8 text-center font-semibold">{tickets}</span>
            <button
              aria-label="Increase tickets"
              className={secondaryButtonClass}
              disabled={tickets >= event.seatsAvailable}
              onClick={() =>
                setTickets((value) => Math.min(event.seatsAvailable, value + 1))
              }
              type="button"
            >
              +
            </button>
          </div>
        </div>

        <p className="mt-4 text-sm text-neutral-500">
          Total:{" "}
          <span className="text-base font-semibold text-neutral-900">
            {formatMoney(event.priceCents * tickets)}
          </span>
        </p>

        <div className="mt-6 flex gap-3">
          <button className={`${primaryButtonClass} flex-1`} disabled={busy} onClick={confirm} type="button">
            Confirm booking
          </button>
          <button className={secondaryButtonClass} onClick={onClose} type="button">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
