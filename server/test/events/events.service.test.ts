import { describe, expect, it } from "vitest";
import { EventsService } from "../../src/modules/events/events.service";
import type {
  Actor,
  EventPatch,
  EventRecord,
  EventRepository,
  NewEvent,
  PriceHistoryRecord,
  SearchFilters,
} from "../../src/modules/events/events.port";

const NOW = new Date("2026-12-20T00:00:00.000Z");
const FUTURE = new Date("2027-01-01T18:00:00.000Z");
const PAST = new Date("2026-01-01T18:00:00.000Z");

const admin: Actor = { userId: "admin-1", role: "admin" };
const member: Actor = { userId: "user-1", role: "user" };

class FakeEvents implements EventRepository {
  readonly events: EventRecord[] = [];
  readonly history: PriceHistoryRecord[] = [];
  lastListNow: Date | null = null;
  lastSearch: { filters: SearchFilters; now: Date } | null = null;
  private seq = 0;

  async findById(id: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.id === id) ?? null;
  }

  async findByCode(code: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.code === code) ?? null;
  }

  async listUpcoming(now: Date): Promise<EventRecord[]> {
    this.lastListNow = now;
    return this.events
      .filter((e) => e.startsAt > now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }

  async search(filters: SearchFilters, now: Date): Promise<EventRecord[]> {
    this.lastSearch = { filters, now };
    return this.listUpcoming(now);
  }

  async createWithPrice(
    input: NewEvent,
    effectiveFrom: Date,
  ): Promise<EventRecord> {
    this.seq += 1;
    const event: EventRecord = {
      id: `event-${this.seq}`,
      code: input.code,
      name: input.name,
      venue: input.venue,
      category: input.category,
      startsAt: input.startsAt,
      priceCents: input.priceCents,
      capacity: input.capacity,
      seatsAvailable: input.seatsAvailable,
      createdById: input.createdById,
      createdAt: effectiveFrom,
    };
    this.events.push(event);
    this.history.push({
      id: `hist-${this.seq}`,
      eventId: event.id,
      priceCents: input.priceCents,
      effectiveFrom,
      effectiveTo: null,
      changedById: input.createdById,
      createdAt: effectiveFrom,
    });
    return event;
  }

  async updateWithPrice(
    id: string,
    patch: EventPatch,
    changedById: string,
    now: Date,
  ): Promise<EventRecord | null> {
    const event = await this.findById(id);
    if (!event) return null;
    if (patch.priceCents !== undefined && patch.priceCents !== event.priceCents) {
      for (const row of this.history) {
        if (row.eventId === id && row.effectiveTo === null) row.effectiveTo = now;
      }
      this.history.push({
        id: `hist-${this.history.length + 1}`,
        eventId: id,
        priceCents: patch.priceCents,
        effectiveFrom: now,
        effectiveTo: null,
        changedById,
        createdAt: now,
      });
    }
    Object.assign(event, patch);
    return event;
  }

  async deleteById(id: string): Promise<boolean> {
    const index = this.events.findIndex((e) => e.id === id);
    if (index < 0) return false;
    this.events.splice(index, 1);
    return true;
  }

  async addSeats(id: string, seats: number): Promise<EventRecord | null> {
    const event = await this.findById(id);
    if (!event) return null;
    event.capacity += seats;
    event.seatsAvailable += seats;
    return event;
  }

  async currentPriceHistory(
    eventId: string,
  ): Promise<PriceHistoryRecord | null> {
    return (
      this.history.find((h) => h.eventId === eventId && h.effectiveTo === null) ??
      null
    );
  }
}

function makeService() {
  const repo = new FakeEvents();
  const service = new EventsService({ events: repo, clock: { now: () => NOW } });
  return { repo, service };
}

function baseInput(overrides: Partial<NewEvent> = {}): NewEvent {
  return {
    code: "EVT-001",
    name: "Jazz Night",
    venue: "Blue Room",
    category: "music",
    startsAt: FUTURE,
    priceCents: 1500,
    capacity: 100,
    seatsAvailable: 100,
    createdById: admin.userId,
    ...overrides,
  };
}

describe("EventsService.createEvent", () => {
  it("creates event and opening price history for admin", async () => {
    const { repo, service } = makeService();
    const event = await service.createEvent(admin, baseInput());
    expect(event.code).toBe("EVT-001");
    expect(repo.history).toHaveLength(1);
    expect(repo.history[0]).toMatchObject({
      eventId: event.id,
      priceCents: 1500,
      effectiveTo: null,
      changedById: "admin-1",
    });
    expect(repo.history[0]?.effectiveFrom).toEqual(NOW);
  });

  it("rejects non-admin with 403", async () => {
    const { service } = makeService();
    await expect(service.createEvent(member, baseInput())).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
    });
  });

  it("rejects duplicate code with 409 code_taken", async () => {
    const { service } = makeService();
    await service.createEvent(admin, baseInput());
    await expect(service.createEvent(admin, baseInput())).rejects.toMatchObject({
      status: 409,
      code: "code_taken",
    });
  });

  it("rejects seatsAvailable above capacity with 400 invalid_seats", async () => {
    const { service } = makeService();
    await expect(
      service.createEvent(admin, baseInput({ seatsAvailable: 101 })),
    ).rejects.toMatchObject({ status: 400, code: "invalid_seats" });
  });
});

describe("EventsService.updateEvent", () => {
  it("appends price history and closes the old row on price change", async () => {
    const { repo, service } = makeService();
    const event = await service.createEvent(admin, baseInput());
    const updated = await service.updateEvent(admin, event.id, {
      priceCents: 2000,
    });
    expect(updated?.priceCents).toBe(2000);
    const current = await repo.currentPriceHistory(event.id);
    expect(current?.priceCents).toBe(2000);
    expect(repo.history).toHaveLength(2);
    expect(repo.history[0]?.effectiveTo).toEqual(NOW);
  });

  it("rejects seatsAvailable below already-sold tickets with 409", async () => {
    const { service } = makeService();
    const event = await service.createEvent(
      admin,
      baseInput({ seatsAvailable: 90 }),
    );
    await expect(
      service.updateEvent(admin, event.id, { seatsAvailable: 5 }),
    ).rejects.toMatchObject({ status: 409, code: "seats_below_sold" });
    await expect(
      service.updateEvent(admin, event.id, { capacity: 5 }),
    ).rejects.toMatchObject({ status: 409, code: "seats_below_sold" });
  });

  it("returns 404 for unknown event and 409 for duplicate code", async () => {
    const { service } = makeService();
    const first = await service.createEvent(admin, baseInput());
    const second = await service.createEvent(
      admin,
      baseInput({ code: "EVT-002" }),
    );
    await expect(
      service.updateEvent(admin, "missing-id", { name: "X" }),
    ).rejects.toMatchObject({ status: 404, code: "event_not_found" });
    await expect(
      service.updateEvent(admin, second.id, { code: first.code }),
    ).rejects.toMatchObject({ status: 409, code: "code_taken" });
  });
});

describe("EventsService delete and addSeats", () => {
  it("admin deletes, non-admin is rejected", async () => {
    const { repo, service } = makeService();
    const event = await service.createEvent(admin, baseInput());
    await expect(service.deleteEvent(member, event.id)).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
    });
    const result = await service.deleteEvent(admin, event.id);
    expect(result).toEqual({ id: event.id, deleted: true });
    expect(await repo.findById(event.id)).toBeNull();
  });

  it("addSeats grows capacity and available seats together", async () => {
    const { service } = makeService();
    const event = await service.createEvent(
      admin,
      baseInput({ seatsAvailable: 90 }),
    );
    const updated = await service.addSeats(admin, event.id, 10);
    expect(updated?.capacity).toBe(110);
    expect(updated?.seatsAvailable).toBe(100);
    await expect(service.addSeats(admin, "missing-id", 5)).rejects.toMatchObject({
      status: 404,
      code: "event_not_found",
    });
  });
});

describe("EventsService list and search", () => {
  it("listUpcoming passes the clock now to the repository", async () => {
    const { repo, service } = makeService();
    await service.createEvent(admin, baseInput());
    await repo.createWithPrice(
      baseInput({ code: "EVT-PAST", startsAt: PAST }),
      NOW,
    );
    const list = await service.listUpcoming();
    expect(repo.lastListNow).toEqual(NOW);
    expect(list.map((e) => e.code)).toEqual(["EVT-001"]);
  });

  it("search passes filters and now through", async () => {
    const { repo, service } = makeService();
    await service.searchEvents({ category: "music", maxPriceCents: 2000 });
    expect(repo.lastSearch?.now).toEqual(NOW);
    expect(repo.lastSearch?.filters).toMatchObject({
      category: "music",
      maxPriceCents: 2000,
    });
  });
});
