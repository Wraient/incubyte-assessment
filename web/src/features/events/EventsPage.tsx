import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { EmptyState, ErrorBanner, inputClass } from "../../components/ui";
import { errorMessage, type EventItem } from "../../lib/api-client";
import { artwork, when, formatMoney } from "../../lib/format";
import { catalogue, updateTicket } from "../../lib/queries";
import { useAuth } from "../../lib/auth-store";
import { lazy, Suspense } from "react";
const BookingDialog = lazy(() =>
  import("./BookingDialog").then((m) => ({ default: m.BookingDialog })),
);

const blank = { venue: "", category: "", from: "", to: "", min: "", max: "" };
export function EventsPage() {
  const { user } = useAuth(),
    navigate = useNavigate(),
    location = useLocation(),
    { eventId } = useParams();
  const { data: events = [], isPending, isFetching, error, refetch } = useQuery(catalogue);
  const search = new URLSearchParams(location.search);
  const q = search.get("q")?.trim().toLowerCase() || "";
  const savedOnly = location.pathname === "/saved";
  const [saved, setSaved] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem("stubly:saved") ?? "[]"),
  );
  const [filters, setFilters] = useState(blank);
  const [expanded, expand] = useState(false);
  const [slide, setSlide] = useState(0);
  const active = Object.values(filters).filter(Boolean).length;
  const matches = events.filter(
    (e) =>
      (!savedOnly || saved.includes(e.id)) &&
      [e.name, e.category, e.venue].some((v) => v.toLowerCase().includes(q)) &&
      (!filters.category || e.category === filters.category) &&
      e.venue.toLowerCase().includes(filters.venue.toLowerCase()) &&
      (!filters.from || Date.parse(e.startsAt) >= Date.parse(filters.from)) &&
      (!filters.to || Date.parse(e.startsAt) <= Date.parse(filters.to)) &&
      (!filters.min || e.priceCents >= Math.round(+filters.min * 100)) &&
      (!filters.max || e.priceCents <= Math.round(+filters.max * 100)),
  );
  const featured = events
    .filter((e) => e.seatsAvailable && Date.parse(e.startsAt) > Date.now())
    .sort((a, b) => Number(b.category === "music") - Number(a.category === "music"));
  const hero =
    !q && !savedOnly && !active && events.length > 1 && featured.length > 0
      ? featured[slide % featured.length]
      : undefined;
  const selected = events.find((e) => e.id === eventId);
  const saveButton = (e: EventItem) => {
    const liked = saved.includes(e.id);
    return (
      <button
        className="like"
        aria-label={(liked ? "Unsave " : "Save ") + e.name}
        aria-pressed={liked}
        onClick={() => {
          const next = liked ? saved.filter((id) => id !== e.id) : [...saved, e.id];
          setSaved(next);
          localStorage.setItem("stubly:saved", JSON.stringify(next));
        }}
      >
        <Heart size={18} fill={liked ? "currentColor" : "none"} />
      </button>
    );
  };
  const open = (event: EventItem) =>
    navigate("/events/" + event.id, { state: { from: location.pathname + location.search } });
  const close = () => (location.state?.from ? navigate(-1) : navigate("/", { replace: true }));
  const field = (key: keyof typeof blank, label: string, type = "text") => (
    <label>
      {label}
      <input
        type={type}
        min={type === "number" ? 0 : undefined}
        className={inputClass}
        value={filters[key]}
        onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <section className="wrap browse">
      {error && (
        <div role="alert">
          {errorMessage(error)}{" "}
          <button className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </div>
      )}
      {isPending && <div className="hero skeleton" aria-label="Loading events" role="status" />}
      {hero && (
        <div
          className={"hero " + (artwork(hero.name, hero.category).endsWith("music.webp") ? "jazz" : "")}
        >
          <img key={hero.id} src={artwork(hero.name, hero.category)} alt="" />
          <div className="copy" key={"copy" + hero.id}>
            <div className="featured">
              <Sparkles size={18} fill="currentColor" />
              Featured event
            </div>
            <h1 className={hero.name.length > 13 ? "long" : ""}>{hero.name}</h1>
            <div className="facts">
              <span>
                <CalendarDays />
                {when(hero.startsAt)}
              </span>
              <span>
                <MapPin />
                {hero.venue}
              </span>
            </div>
            <div className="heroActions">
              <button className="solid" onClick={() => open(hero)}>
                Get tickets <ArrowRight size={19} />
              </button>
              {saveButton(hero)}
            </div>
          </div>
          {featured.length > 1 && (
            <div className="arrows">
              {[-1, 1].map((n) => (
                <button
                  key={n}
                  aria-label={n < 0 ? "Previous event" : "Next event"}
                  onClick={() => setSlide((slide + n + featured.length) % featured.length)}
                >
                  {n < 0 ? <ChevronLeft /> : <ChevronRight />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="heading">
        <h2>{savedOnly ? "Saved events" : q ? "Search results" : "Upcoming events"}</h2>
        <button className="outlineBtn" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <SlidersHorizontal size={17} />
          Filters {active || ""}
        </button>
      </div>
      {expanded && (
        <div className="filters">
          {field("venue", "Venue")}
          <label>
            Category
            <select
              className={inputClass}
              value={filters.category}
              onChange={(e) => setFilters({ ...filters, category: e.target.value })}
            >
              <option value="">All</option>
              {[...new Set(events.map((e) => e.category))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {field("from", "From", "datetime-local")}
          {field("to", "To", "datetime-local")}
          {field("min", "Min price ($)", "number")}
          {field("max", "Max price ($)", "number")}
          <button onClick={() => setFilters(blank)}>Reset</button>
          <button aria-label="Close filters" onClick={() => expand(false)}>
            <X size={18} />
          </button>
        </div>
      )}
      {eventId && !selected && !isFetching && !error && (
        <ErrorBanner error="This event is no longer available." />
      )}
      {isPending ? (
        <div className="shows">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="poster skeleton" />
          ))}
        </div>
      ) : !matches.length && !error ? (
        <EmptyState>
          {savedOnly && !saved.length ? "No saved events yet." : "No matching events."}{" "}
          <button
            className="underline"
            onClick={() => {
              setFilters(blank);
              navigate("/");
            }}
          >
            All events
          </button>
        </EmptyState>
      ) : (
        <div className="shows">
          {matches
            .filter((e) => e.id !== hero?.id)
            .map((e) => {
              const reason =
                Date.parse(e.startsAt) <= Date.now()
                  ? "Already started"
                  : !e.seatsAvailable
                    ? "Sold out"
                    : "";
              const date = new Date(e.startsAt);
              return (
                <article className="show" key={e.id}>
                  <button
                    className="showBody"
                    aria-label="Book"
                    aria-describedby={e.id}
                    disabled={!!reason}
                    onClick={() => open(e)}
                  >
                    <div className="poster">
                      <img alt="" loading="lazy" decoding="async" src={artwork(e.name, e.category)} />
                      <time>
                        {date.toLocaleString("en-US", { month: "short" })}
                        <b>{date.getDate()}</b>
                      </time>
                    </div>
                    <h3 id={e.id}>{e.name}</h3>
                    <p>{when(e.startsAt)}</p>
                    <p>{e.venue}</p>
                    <strong>{reason || (e.priceCents ? formatMoney(e.priceCents) : "Free")}</strong>
                  </button>
                  {saveButton(e)}
                </article>
              );
            })}
        </div>
      )}
      {selected && (
        <Suspense fallback={null}>
        <BookingDialog
          key={selected.id}
          event={selected}
          initialCount={location.state?.count}
          onClose={close}
          onLogin={
            user
              ? undefined
              : (count) =>
                  navigate("/login", {
                    state: { returnTo: location.pathname, count },
                    replace: true,
                  })
          }
          onBooked={(ticket) => {
            if (!user) return;
            updateTicket(user.id, { ...ticket, event: selected });
            navigate("/my-bookings/" + ticket.id, { replace: true, state: { purchased: true } });
          }}
        />
        </Suspense>
      )}
    </section>
  );
}
