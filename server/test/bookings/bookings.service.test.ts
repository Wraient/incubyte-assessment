import { describe, expect, it } from "vitest";
import { BookingsService } from "../../src/modules/bookings/bookings.service";
import type {
  BookingRecord,
  BookingRepository,
  BookingSnapshotFields,
  BookingWithEvent,
  CreateBookingCommand,
} from "../../src/modules/bookings/bookings.port";
import type {
  EventRecord,
  EventRepository,
} from "../../src/modules/events/events.port";

const NOW = new Date("2026-12-20T00:00:00.000Z");
const FUTURE = new Date("2027-01-01T18:00:00.000Z");
const PAST = new Date("2026-01-01T18:00:00.000Z");

class FakeEvents implements EventRepository {
  event: EventRecord | null = null;

  async findById(): Promise<EventRecord | null> {
    return this.event;
  }
  async findByCode(): Promise<EventRecord | null> {
    return null;
  }
  async listUpcoming(): Promise<EventRecord[]> {
    return [];
  }
  async search(): Promise<EventRecord[]> {
    return [];
  }
  async createWithPrice(): Promise<EventRecord> {
    throw new Error("unused");
  }
  async updateWithPrice(): Promise<EventRecord | null> {
    return null;
  }
  async deleteById(): Promise<boolean> {
    return false;
  }
  async addSeats(): Promise<EventRecord | null> {
    return null;
  }
  async currentPriceHistory() {
    return null;
  }
}

class FakeBookings implements BookingRepository {
  booking: BookingRecord | null = null;
  lastCommand: CreateBookingCommand | null = null;
  lastCancel: { id: string; userId: string } | null = null;

  async createBookingAtomic(
    command: CreateBookingCommand,
  ): Promise<BookingRecord> {
    this.lastCommand = command;
    if (!this.booking) throw new Error("preset booking required");
    return this.booking;
  }

  async findById(): Promise<BookingRecord | null> {
    return this.booking;
  }

  async listByUser(userId: string): Promise<BookingWithEvent[]> {
    if (!this.booking || this.booking.userId !== userId) return [];
    return [
      {
        ...this.booking,
        event: {
          name: "Jazz Night",
          venue: "Blue Room",
          startsAt: new Date("2030-01-01T00:00:00.000Z"),
        },
      },
    ];
  }

  async cancelAtomic(
    id: string,
    userId: string,
    now?: Date,
  ): Promise<BookingRecord> {
    this.lastCancel = { id, userId, now } as never;
    if (!this.booking) throw new Error("preset booking required");
    return { ...this.booking, status: "cancelled" };
  }
}

const fakeSigner = {
  sign(fields: BookingSnapshotFields) {
    return { hmac: `hmac:${fields.priceHistoryId}:${fields.totalCents}`, keyVersion: 1 };
  },
  verify(fields: BookingSnapshotFields, hmac: string, keyVersion: number) {
    return keyVersion === 1 && hmac === `hmac:${fields.priceHistoryId}:${fields.totalCents}`;
  },
};

function futureEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    id: "event-1",
    code: "EVT-001",
    name: "Jazz Night",
    venue: "Blue Room",
    category: "music",
    startsAt: FUTURE,
    priceCents: 1500,
    capacity: 100,
    seatsAvailable: 100,
    createdById: "admin-1",
    createdAt: NOW,
    ...overrides,
  };
}

function confirmedBooking(
  overrides: Partial<BookingRecord> = {},
): BookingRecord {
  return {
    id: "booking-1",
    userId: "user-1",
    eventId: "event-1",
    priceHistoryId: "hist-1",
    tickets: 2,
    unitPriceCents: 1500,
    totalCents: 3000,
    status: "confirmed",
    snapshotHmac: "hmac:hist-1:3000",
    signingKeyVersion: 1,
    createdAt: NOW,
    ...overrides,
  };
}

function makeService() {
  const events = new FakeEvents();
  const bookings = new FakeBookings();
  const service = new BookingsService({
    events,
    bookings,
    signer: fakeSigner,
    clock: { now: () => NOW },
  });
  return { events, bookings, service };
}

describe("BookingsService.book", () => {
  it("delegates one atomic command and returns the booking DTO", async () => {
    const { events, bookings, service } = makeService();
    events.event = futureEvent();
    bookings.booking = confirmedBooking();

    const result = await service.book("user-1", "event-1", 2);

    expect(bookings.lastCommand).toEqual({
      userId: "user-1",
      eventId: "event-1",
      tickets: 2,
      now: NOW,
    });
    expect(result).toMatchObject({
      id: "booking-1",
      eventId: "event-1",
      tickets: 2,
      unitPriceCents: 1500,
      totalCents: 3000,
      status: "confirmed",
    });
    expect(result).not.toHaveProperty("snapshotHmac");
  });

  it("rejects unknown event, started event, and sold out before the repository", async () => {
    const { events, bookings, service } = makeService();

    await expect(service.book("user-1", "missing", 1)).rejects.toMatchObject({
      status: 404,
      code: "event_not_found",
    });

    events.event = futureEvent({ startsAt: PAST });
    await expect(service.book("user-1", "event-1", 1)).rejects.toMatchObject({
      status: 409,
      code: "already_started",
    });

    events.event = futureEvent({ seatsAvailable: 1 });
    await expect(service.book("user-1", "event-1", 2)).rejects.toMatchObject({
      status: 409,
      code: "sold_out",
    });
    expect(bookings.lastCommand).toBeNull();
  });

  it("rejects non-positive and fractional ticket counts with 400", async () => {
    const { events, service } = makeService();
    events.event = futureEvent();
    await expect(service.book("user-1", "event-1", 0)).rejects.toMatchObject({
      status: 400,
      code: "invalid_tickets",
    });
    await expect(service.book("user-1", "event-1", 1.5)).rejects.toMatchObject({
      status: 400,
      code: "invalid_tickets",
    });
  });
});

describe("BookingsService.cancel", () => {
  it("cancels through the atomic repository command for the owner", async () => {
    const { events, bookings, service } = makeService();
    events.event = futureEvent();
    bookings.booking = confirmedBooking();

    const result = await service.cancel("user-1", "booking-1");

    expect(bookings.lastCancel).toEqual({
      id: "booking-1",
      userId: "user-1",
      now: NOW,
    });
    expect(result.status).toBe("cancelled");
  });

  it("rejects non-owner, already cancelled, started, and unknown bookings", async () => {
    const { events, bookings, service } = makeService();
    events.event = futureEvent();
    bookings.booking = confirmedBooking();

    await expect(service.cancel("user-2", "booking-1")).rejects.toMatchObject({
      status: 403,
      code: "not_owner",
    });

    bookings.booking = confirmedBooking({ status: "cancelled" });
    await expect(service.cancel("user-1", "booking-1")).rejects.toMatchObject({
      status: 409,
      code: "already_cancelled",
    });

    bookings.booking = confirmedBooking();
    events.event = futureEvent({ startsAt: PAST });
    await expect(service.cancel("user-1", "booking-1")).rejects.toMatchObject({
      status: 409,
      code: "already_started",
    });

    bookings.booking = null;
    await expect(service.cancel("user-1", "missing")).rejects.toMatchObject({
      status: 404,
      code: "booking_not_found",
    });
  });
});

describe("BookingsService list and integrity", () => {
  it("lists only the caller's bookings through the repository", async () => {
    const { bookings, service } = makeService();
    bookings.booking = confirmedBooking();
    const mine = await service.listMine("user-1");
    expect(mine.map((b) => b.id)).toEqual(["booking-1"]);
    expect(await service.listMine("user-2")).toEqual([]);
  });

  it("verifyIntegrity accepts the signed record and rejects tampered totals", async () => {
    const { service } = makeService();
    expect(service.verifyIntegrity(confirmedBooking())).toBe(true);
    expect(
      service.verifyIntegrity(confirmedBooking({ totalCents: 999 })),
    ).toBe(false);
  });
});
