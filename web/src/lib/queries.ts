import { QueryClient, queryOptions } from "@tanstack/react-query";
import { api, type BookingItem, type EventItem } from "./api-client";

export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15000 } },
});
const storageKey = "stubly:events";
export const catalogue = queryOptions({
  queryKey: ["events"],
  queryFn: api.listEvents,
  initialData: (): EventItem[] | undefined => {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey) ?? "null")?.filter(
        (e: EventItem) => Date.parse(e.startsAt) > Date.now(),
      );
    } catch {
      return undefined;
    }
  },
  initialDataUpdatedAt: 0,
});
// Persist only public data, including changes applied from mutation responses.
cache.getQueryCache().subscribe(({ query, type }) => {
  if (type !== "updated" || query.queryKey[0] !== "events" || !query.state.data) return;
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(query.state.data));
  } catch {
    /* Storage may be unavailable. */
  }
});
export const mine = (userId: string) =>
  queryOptions({ queryKey: ["tickets", userId], queryFn: api.myBookings });
export function updateTicket(userId: string, ticket: BookingItem) {
  const key = mine(userId).queryKey;
  void cache.cancelQueries({ queryKey: key });
  const previous = cache.getQueryData(key);
  const needsRefresh = !previous || cache.getQueryState(key)?.isInvalidated;
  cache.setQueryData(
    key,
    [ticket, ...(previous ?? []).filter((b) => b.id !== ticket.id)].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    ),
  );
  if (needsRefresh) void cache.invalidateQueries({ queryKey: key, refetchType: "none" });
  // Keep return navigation immediate. Reconcile other buyers' changes when the list reopens.
  const delta = ticket.status === "confirmed" ? -ticket.tickets : ticket.tickets;
  cache.setQueryData(catalogue.queryKey, (events) =>
    events?.map((e) =>
      e.id === ticket.eventId
        ? { ...e, seatsAvailable: Math.min(e.capacity, Math.max(0, e.seatsAvailable + delta)) }
        : e,
    ),
  );
  void cache.invalidateQueries({ queryKey: catalogue.queryKey, refetchType: "none" });
}
