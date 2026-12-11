import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ErrorBanner,
  LoadingState,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../../components/ui";
import {
  api,
  errorMessage,
  type EventItem,
} from "../../lib/api-client";
import { formatMoney } from "../../lib/format";
import { useAuth } from "../../lib/auth-store";

interface EventForm {
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  priceDollars: string;
  capacity: string;
  seatsAvailable: string;
}

const emptyForm: EventForm = {
  code: "",
  name: "",
  venue: "",
  category: "",
  startsAt: "",
  priceDollars: "",
  capacity: "",
  seatsAvailable: "",
};

function toForm(event: EventItem): EventForm {
  return {
    code: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: event.startsAt.slice(0, 16),
    priceDollars: String(event.priceCents / 100),
    capacity: String(event.capacity),
    seatsAvailable: String(event.seatsAvailable),
  };
}

export function AdminPage() {
  const auth = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<EventForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [addSeatsById, setAddSeatsById] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await api.listEvents());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (auth.user?.role === "admin") void load();
    else setLoading(false);
  }, [auth.user, load]);

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = {
        code: form.code.trim(),
        name: form.name.trim(),
        venue: form.venue.trim(),
        category: form.category.trim(),
        startsAt: new Date(form.startsAt).toISOString(),
        priceCents: Math.round(Number(form.priceDollars) * 100),
        capacity: Number(form.capacity),
        ...(form.seatsAvailable.trim()
          ? { seatsAvailable: Number(form.seatsAvailable) }
          : {}),
      };
      if (editingId) {
        await api.updateEvent(editingId, payload);
      } else {
        await api.createEvent(payload);
      }
      setForm(emptyForm);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteEvent(id);
      setConfirmDeleteId(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const addSeats = async (id: string) => {
    const seats = Number(addSeatsById[id] ?? "");
    if (!Number.isInteger(seats) || seats < 1) {
      setError("Enter a positive whole number of seats to add.");
      return;
    }
    setError(null);
    try {
      await api.addSeats(id, seats);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (!auth.user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-neutral-600">Log in as an admin to manage events.</p>
        <Link className="mt-3 inline-block font-medium underline" to="/login">
          Go to login
        </Link>
      </div>
    );
  }

  if (auth.user.role !== "admin") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-neutral-600">Admins only. Your account cannot manage events.</p>
      </div>
    );
  }

  const field = (
    label: string,
    key: keyof EventForm,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className="block text-xs font-medium text-neutral-500" key={key}>
      {label}
      <input
        className={inputClass}
        required={key !== "seatsAvailable"}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        {...props}
      />
    </label>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-bold tracking-tight">Admin events</h1>
      <div className="mt-6">
        <ErrorBanner error={error} />
      </div>

      <form
        className="mt-6 grid gap-3 rounded-2xl border border-neutral-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={submit}
      >
        <h2 className="text-lg font-semibold sm:col-span-2 lg:col-span-4">
          {editingId ? "Edit event" : "Create event"}
        </h2>
        {field("Code", "code")}
        {field("Name", "name")}
        {field("Venue", "venue")}
        {field("Category", "category")}
        {field("Starts at", "startsAt", { type: "datetime-local" })}
        {field("Price ($)", "priceDollars", { type: "number", min: "0", step: "0.01" })}
        {field("Capacity", "capacity", { type: "number", min: "1", step: "1" })}
        {field("Seats available (optional)", "seatsAvailable", {
          type: "number",
          min: "0",
          step: "1",
        })}
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
          <button className={primaryButtonClass} disabled={busy} type="submit">
            {editingId ? "Save changes" : "Create event"}
          </button>
          {editingId ? (
            <button
              className={secondaryButtonClass}
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm);
              }}
              type="button"
            >
              Cancel edit
            </button>
          ) : null}
        </div>
      </form>

      {loading ? (
        <LoadingState label="Loading events…" />
      ) : (
        <div className="mt-8 space-y-3">
          {events.map((event) => (
            <article
              className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm"
              key={event.id}
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{event.name}</p>
                <p className="text-sm text-neutral-500">
                  {event.code} · {formatMoney(event.priceCents)} ·{" "}
                  {event.seatsAvailable}/{event.capacity} seats
                </p>
              </div>
              <input
                aria-label={`Seats to add for ${event.code}`}
                className={`${inputClass} w-24`}
                min="1"
                onChange={(e) =>
                  setAddSeatsById({ ...addSeatsById, [event.id]: e.target.value })
                }
                placeholder="Add"
                type="number"
                value={addSeatsById[event.id] ?? ""}
              />
              <button
                className={secondaryButtonClass}
                onClick={() => void addSeats(event.id)}
                type="button"
              >
                Add seats
              </button>
              <button
                className={secondaryButtonClass}
                onClick={() => {
                  setEditingId(event.id);
                  setForm(toForm(event));
                }}
                type="button"
              >
                Edit
              </button>
              {confirmDeleteId === event.id ? (
                <>
                  <button
                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                    disabled={busy}
                    onClick={() => void remove(event.id)}
                    type="button"
                  >
                    Confirm delete
                  </button>
                  <button
                    className={secondaryButtonClass}
                    onClick={() => setConfirmDeleteId(null)}
                    type="button"
                  >
                    Keep
                  </button>
                </>
              ) : (
                <button
                  className={secondaryButtonClass}
                  onClick={() => setConfirmDeleteId(event.id)}
                  type="button"
                >
                  Delete
                </button>
              )}
            </article>
          ))}
          {events.length === 0 ? (
            <p className="py-8 text-center text-sm text-neutral-500">
              No upcoming events yet. Create the first one above.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
