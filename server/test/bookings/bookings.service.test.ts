import { describe, expect, it } from "vitest";
import { BookingsService } from "../../src/modules/bookings/bookings.service";
import type {
  BookingRecord,
  BookingRepository,
  BookingSnapshotFields,
  BookingWithEvent,
  CreateBookingCommand,
} from "../../src/modules/bookings/bookings.port";
import { AppError } from "../../src/shared/errors";

const NOW = new Date("2026-12-20T00:00:00.000Z");

// Mirrors the real PrismaBookingRepository contract: existence, ownership,
// status, and start-time checks happen inside the atomic commands.
class FakeBookings implements BookingRepository {
  booking: BookingRecord | null = null;
  createError: AppError | null = null;
  eventStarted = false;
  lastCommand: CreateBookingCommand | null = null;
  lastCancel: { id: string; userId: string; now: Date } | null = null;

  async createBookingAtomic(
    command: CreateBookingCommand,
  ): Promise<BookingRecord> {
    this.lastCommand = command;
    if (this.createError) throw this.createError;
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
    now: Date,
  ): Promise<BookingRecord> {
    this.lastCancel = { id, userId, now };
    if (!this.booking) {
      throw new AppError(404, "booking_not_found", "Booking not found");
    }
    if (this.booking.userId !== userId) {
      throw new AppError(403, "not_owner", "Booking belongs to another user");
    }
    if (this.booking.status !== "confirmed") {
      throw new AppError(409, "already_cancelled", "Booking already cancelled");
    }
    if (this.eventStarted) {
      throw new AppError(409, "already_started", "Event has already started");
    }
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
  const bookings = new FakeBookings();
  const service = new BookingsService({
    bookings,
    signer: fakeSigner,
    clock: { now: () => NOW },
  });
  return { bookings, service };
}

describe("BookingsService.book", () => {
  it("delegates one atomic command and returns the booking DTO", async () => {
    const { bookings, service } = makeService();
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

  it("propagates repository errors for unknown, started, and sold-out events", async () => {
    const { bookings, service } = makeService();

    bookings.createError = new AppError(404, "event_not_found", "Event not found");
    await expect(service.book("user-1", "missing", 1)).rejects.toMatchObject({
      status: 404,
      code: "event_not_found",
    });

    bookings.createError = new AppError(
      409,
      "already_started",
      "Event has already started",
    );
    await expect(service.book("user-1", "event-1", 1)).rejects.toMatchObject({
      status: 409,
      code: "already_started",
    });

    bookings.createError = new AppError(409, "sold_out", "Not enough seats left");
    await expect(service.book("user-1", "event-1", 2)).rejects.toMatchObject({
      status: 409,
      code: "sold_out",
    });
  });

  it("rejects non-positive and fractional ticket counts with 400 before the repository", async () => {
    const { bookings, service } = makeService();
    bookings.booking = confirmedBooking();
    await expect(service.book("user-1", "event-1", 0)).rejects.toMatchObject({
      status: 400,
      code: "invalid_tickets",
    });
    await expect(service.book("user-1", "event-1", 1.5)).rejects.toMatchObject({
      status: 400,
      code: "invalid_tickets",
    });
    expect(bookings.lastCommand).toBeNull();
  });
});

describe("BookingsService.cancel", () => {
  it("cancels through the atomic repository command for the owner", async () => {
    const { bookings, service } = makeService();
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
    const { bookings, service } = makeService();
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
    bookings.eventStarted = true;
    await expect(service.cancel("user-1", "booking-1")).rejects.toMatchObject({
      status: 409,
      code: "already_started",
    });

    bookings.booking = null;
    bookings.eventStarted = false;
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
