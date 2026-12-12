export interface Actor {
  userId: string;
  role: "user" | "admin";
}

export interface AgendaItem {
  time: string;
  label: string;
}

export interface EventRecord {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: Date;
  priceCents: number;
  capacity: number;
  seatsAvailable: number;
  description?: string | null;
  agenda?: AgendaItem[] | null;
  terms?: string | null;
  createdById: string;
  createdAt: Date;
}

export interface PriceHistoryRecord {
  id: string;
  eventId: string;
  priceCents: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  changedById: string;
  createdAt: Date;
}

export interface NewEvent {
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: Date;
  priceCents: number;
  capacity: number;
  seatsAvailable: number;
  description?: string;
  agenda?: AgendaItem[];
  terms?: string;
  createdById: string;
}

export interface EventPatch {
  code?: string;
  name?: string;
  venue?: string;
  category?: string;
  startsAt?: Date;
  priceCents?: number;
  capacity?: number;
  seatsAvailable?: number;
  description?: string;
  agenda?: AgendaItem[];
  terms?: string;
}

export interface SearchFilters {
  name?: string;
  venue?: string;
  category?: string;
  from?: Date;
  to?: Date;
  minPriceCents?: number;
  maxPriceCents?: number;
}

export interface EventRepository {
  findById(id: string): Promise<EventRecord | null>;
  findByCode(code: string): Promise<EventRecord | null>;
  listUpcoming(now: Date): Promise<EventRecord[]>;
  search(filters: SearchFilters, now: Date): Promise<EventRecord[]>;
  createWithPrice(
    input: NewEvent,
    effectiveFrom: Date,
  ): Promise<EventRecord>;
  updateWithPrice(
    id: string,
    patch: EventPatch,
    changedById: string,
    now: Date,
  ): Promise<EventRecord | null>;
  deleteById(id: string): Promise<boolean>;
  addSeats(id: string, seats: number): Promise<EventRecord | null>;
  currentPriceHistory(eventId: string): Promise<PriceHistoryRecord | null>;
}

export interface EventsServiceDeps {
  events: EventRepository;
  clock: { now(): Date };
}
