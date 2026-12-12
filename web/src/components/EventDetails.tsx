import { useEffect, useRef } from "react";
import type { EventItem } from "../lib/api-client";

const fallbackTerms =
  "Bring your booking reference for entry. Please arrive before the event starts; late seating may wait for a suitable break in the programme.";

export function EventDetails({ event }: { event: EventItem }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const targets = root.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!("IntersectionObserver" in window)) {
      targets.forEach((t) => t.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.12 },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [event.id, event.description, event.agenda, event.terms]);

  const agenda = event.agenda?.filter((a) => a && a.time && a.label) ?? [];
  const paragraphs = (event.description ?? "")
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const termLines = (event.terms?.trim() ? event.terms : fallbackTerms)
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (!paragraphs.length && !agenda.length && !event.terms?.trim()) return null;

  return (
    <div className="eventDetails" ref={ref}>
      {paragraphs.length > 0 && (
        <section className="reveal" data-reveal aria-label="About this event">
          <h3>About this event</h3>
          {paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </section>
      )}
      {agenda.length > 0 && (
        <section className="reveal" data-reveal aria-label="Agenda">
          <h3>Agenda</h3>
          <ol className="agenda">
            {agenda.map((item, i) => (
              <li key={i} style={{ transitionDelay: `${i * 60}ms` }}>
                <time>{item.time}</time>
                <span>{item.label}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="reveal" data-reveal aria-label="Good to know">
        <h3>Good to know</h3>
        {termLines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </section>
    </div>
  );
}
