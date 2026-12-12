export interface AuthUser {
  id: string;
  email: string;
  role: "user" | "admin";
}

export interface AuthResult {
  user: AuthUser;
  token: string;
}

export interface AgendaItem {
  time: string;
  label: string;
}

export interface EventItem {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  priceCents: number;
  capacity: number;
  seatsAvailable: number;
  description?: string | null;
  agenda?: AgendaItem[] | null;
  terms?: string | null;
  createdById: string;
  createdAt: string;
}

export interface BookingItem {
  event?: Pick<EventItem, "name" | "venue" | "startsAt">;
  id: string;
  eventId: string;
  tickets: number;
  unitPriceCents: number;
  totalCents: number;
  status: "confirmed" | "cancelled";
  createdAt: string;
}

export interface CreateEventInput {
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  priceCents: number;
  capacity: number;
  seatsAvailable?: number;
  description?: string;
  agenda?: AgendaItem[];
  terms?: string;
}

export type EventPatch = Partial<CreateEventInput>;

export interface SearchParams {
  name?: string;
  venue?: string;
  category?: string;
  from?: string;
  to?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const basePath =
  import.meta.env.BASE_URL === "/" ? "" : import.meta.env.BASE_URL.replace(/\/$/, "");

let tokenProvider: () => string | null = () => null;

export function setTokenProvider(provider: () => string | null): void {
  tokenProvider = provider;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body) headers["content-type"] = "application/json";
  const token = tokenProvider();
  if (token) headers.authorization = `Bearer ${token}`;

  const res = await fetch(basePath + path, { ...init, headers });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    throw new ApiError(
      res.status,
      body?.error?.code ?? "request_failed",
      body?.error?.message ?? "Request failed",
    );
  }
  return (await res.json()) as T;
}

function toQuery(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const api = {
  register(email: string, password: string) {
    return request<AuthResult>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  login(email: string, password: string) {
    return request<AuthResult>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  listEvents() {
    return request<EventItem[]>("/api/events");
  },
  searchEvents(params: SearchParams) {
    return request<EventItem[]>(`/api/events/search${toQuery(params)}`);
  },
  createEvent(input: CreateEventInput) {
    return request<EventItem>("/api/events", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
  updateEvent(id: string, patch: EventPatch) {
    return request<EventItem>(`/api/events/${id}`, {
      method: "PUT",
      body: JSON.stringify(patch),
    });
  },
  deleteEvent(id: string) {
    return request<{ id: string; deleted: true }>(`/api/events/${id}`, {
      method: "DELETE",
    });
  },
  addSeats(id: string, seats: number) {
    return request<EventItem>(`/api/events/${id}/add-seats`, {
      method: "POST",
      body: JSON.stringify({ seats }),
    });
  },
  book(eventId: string, tickets: number) {
    return request<BookingItem>(`/api/events/${eventId}/book`, {
      method: "POST",
      body: JSON.stringify({ tickets }),
    });
  },
  myBookings() {
    return request<BookingItem[]>("/api/bookings/me");
  },
  cancelBooking(id: string) {
    return request<BookingItem>(`/api/bookings/${id}/cancel`, {
      method: "POST",
    });
  },
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const messages: Record<string, string> = {
      email_taken: "An account with this email already exists.",
      invalid_credentials: "Invalid email or password.",
      sold_out: "Not enough seats left right now.",
      already_started: "This event has already started.",
      already_cancelled: "This booking is already cancelled.",
      not_owner: "This booking belongs to another user.",
      code_taken: "That event code is already in use.",
      has_bookings: "This event has bookings and cannot be deleted.",
      invalid_token: "Your session has expired. Please log in again.",
      forbidden: "Admins only.",
    };
    return messages[err.code] ?? err.message;
  }
  return "Something went wrong. Please try again.";
}
