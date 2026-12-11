import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../../components/ui";
import { api, errorMessage, type EventItem, type SearchParams } from "../../lib/api-client";
import { formatDateTime, formatMoney } from "../../lib/format";
import { useAuth } from "../../lib/auth-store";
import { BookingDialog } from "./BookingDialog";

interface FilterState {
  name: string;
  venue: string;
  category: string;
  from: string;
  to: string;
  minPrice: string;
  maxPrice: string;
}

const emptyFilters: FilterState = {
  name: "",
  venue: "",
  category: "",
  from: "",
  to: "",
  minPrice: "",
  maxPrice: "",
};

function toSearchParams(filters: FilterState): SearchParams | null {
  const hasAny = Object.values(filters).some((value) => value.trim() !== "");
  if (!hasAny) return null;
  const params: SearchParams = {};
  if (filters.name.trim()) params.name = filters.name.trim();
  if (filters.venue.trim()) params.venue = filters.venue.trim();
  if (filters.category.trim()) params.category = filters.category.trim();
  if (filters.from) params.from = new Date(filters.from).toISOString();
  if (filters.to) params.to = new Date(filters.to).toISOString();
  if (filters.minPrice.trim()) {
    params.minPriceCents = Math.round(Number(filters.minPrice) * 100);
  }
  if (filters.maxPrice.trim()) {
    params.maxPriceCents = Math.round(Number(filters.maxPrice) * 100);
  }
  return params;
}

export function EventsPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [selected, setSelected] = useState<EventItem | null>(null);

  const load = useCallback(async (active: FilterState) => {
    setLoading(true);
    setError(null);
    try {
      const params = toSearchParams(active);
      const result = params ? await api.searchEvents(params) : await api.listEvents();
      setEvents(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(emptyFilters);
  }, [load]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    void load(filters);
  };

  const clearFilters = () => {
    setFilters(emptyFilters);
    void load(emptyFilters);
  };

  const now = Date.now();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-bold tracking-tight">Upcoming events</h1>

      <form
        className="mt-6 grid grid-cols-2 gap-3 rounded-2xl border border-neutral-200 bg-white p-4 md:grid-cols-4"
        onSubmit={submitSearch}
      >
        <label className="text-xs font-medium text-neutral-500">
          Search name
          <input
            className={inputClass}
            value={filters.name}
            onChange={(e) => setFilters({ ...filters, name: e.target.value })}
            placeholder="Jazz"
          />
        </label>
        <label className="text-xs font-medium text-neutral-500">
          Venue
          <input
            className={inputClass}
            value={filters.venue}
            onChange={(e) => setFilters({ ...filters, venue: e.target.value })}
            placeholder="Blue Room"
          />
        </label>
        <label className="text-xs font-medium text-neutral-500">
          Category
          <input
            className={inputClass}
            value={filters.category}
            onChange={(e) => setFilters({ ...filters, category: e.target.value })}
            placeholder="music"
          />
        </label>
        <label className="text-xs font-medium text-neutral-500">
          From
          <input
            className={inputClass}
            type="datetime-local"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </label>
        <label className="text-xs font-medium text-neutral-500">
          To
          <input
            className={inputClass}
            type="datetime-local"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </label>
        <label className="text-xs font-medium text-neutral-500">
          Min price ($)
          <input
            className={inputClass}
            min="0"
            step="0.01"
            type="number"
            value={filters.minPrice}
            onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })}
          />
        </label>
        <label className="text-xs font-medium text-neutral-500">
          Max price ($)
          <input
            className={inputClass}
            min="0"
            step="0.01"
            type="number"
            value={filters.maxPrice}
            onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
          />
        </label>
        <div className="flex items-end gap-2">
          <button className={primaryButtonClass} type="submit">
            Search
          </button>
          <button className={secondaryButtonClass} onClick={clearFilters} type="button">
            Clear
          </button>
        </div>
      </form>

      <div className="mt-6">
        <ErrorBanner error={error} />
      </div>

      {loading ? (
        <LoadingState label="Loading events…" />
      ) : events.length === 0 ? (
        <EmptyState>No upcoming events match your search.</EmptyState>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => {
            const started = new Date(event.startsAt).getTime() <= now;
            const soldOut = event.seatsAvailable <= 0;
            const disabled = started || soldOut;
            return (
              <article
                className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"
                key={event.id}
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{event.name}</h2>
                  <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
                    {event.category}
                  </span>
                </div>
                <p className="mt-1 text-sm text-neutral-500">
                  {formatDateTime(event.startsAt)}
                </p>
                <p className="text-sm text-neutral-500">{event.venue}</p>
                <div className="mt-4 flex items-end justify-between">
                  <div>
                    <p className="font-semibold">{formatMoney(event.priceCents)}</p>
                    <p className="text-xs text-neutral-500">
                      {soldOut ? "Sold out" : `${event.seatsAvailable} seats left`}
                    </p>
                  </div>
                  <button
                    className={primaryButtonClass}
                    disabled={disabled}
                    onClick={() => {
                      if (!auth.user) {
                        navigate("/login");
                      } else {
                        setSelected(event);
                      }
                    }}
                    type="button"
                  >
                    Book
                  </button>
                </div>
                {started ? (
                  <p className="mt-2 text-right text-xs text-neutral-400">
                    Already started
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {selected ? (
        <BookingDialog
          event={selected}
          onClose={() => setSelected(null)}
          onBooked={() => {
            setSelected(null);
            void load(filters);
          }}
        />
      ) : null}
    </div>
  );
}
