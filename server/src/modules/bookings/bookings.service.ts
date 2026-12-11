import { AppError } from "../../shared/errors";
import type {
  BookingEventSummary,
  BookingRecord,
  BookingsServiceDeps,
} from "./bookings.port";

export interface BookingDTO {
  id: string;
  eventId: string;
  tickets: number;
  unitPriceCents: number;
  totalCents: number;
  status: "confirmed" | "cancelled";
  createdAt: Date;
  event?: BookingEventSummary;
}

export class BookingsService {
  private readonly deps: BookingsServiceDeps;

  constructor(deps: BookingsServiceDeps) {
    this.deps = deps;
  }

  async book(
    userId: string,
    eventId: string,
    tickets: number,
  ): Promise<BookingDTO> {
    if (!Number.isInteger(tickets) || tickets < 1) {
      throw new AppError(400, "invalid_tickets", "Tickets must be a positive whole number");
    }
    const event = await this.deps.events.findById(eventId);
    if (!event) {
      throw new AppError(404, "event_not_found", "Event not found");
    }
    const now = this.deps.clock.now();
    if (event.startsAt <= now) {
      throw new AppError(409, "already_started", "Event has already started");
    }
    if (event.seatsAvailable < tickets) {
      throw new AppError(409, "sold_out", "Not enough seats left");
    }
    let booking: BookingRecord;
    try {
      booking = await this.deps.bookings.createBookingAtomic({
        userId,
        eventId,
        tickets,
        now,
      });
    } catch (err) {
      if ((err as { code?: unknown } | null)?.code === "P2003") {
        throw new AppError(404, "event_not_found", "Event not found");
      }
      throw err;
    }
    return this.toDTO(booking);
  }

  async cancel(userId: string, bookingId: string): Promise<BookingDTO> {
    const booking = await this.deps.bookings.findById(bookingId);
    if (!booking) {
      throw new AppError(404, "booking_not_found", "Booking not found");
    }
    if (booking.userId !== userId) {
      throw new AppError(403, "not_owner", "Booking belongs to another user");
    }
    if (booking.status !== "confirmed") {
      throw new AppError(409, "already_cancelled", "Booking already cancelled");
    }
    const event = await this.deps.events.findById(booking.eventId);
    if (!event) {
      throw new AppError(404, "event_not_found", "Event not found");
    }
    if (event.startsAt <= this.deps.clock.now()) {
      throw new AppError(409, "already_started", "Event has already started");
    }
    const cancelled = await this.deps.bookings.cancelAtomic(
      bookingId,
      userId,
      this.deps.clock.now(),
    );
    return this.toDTO(cancelled);
  }

  async listMine(userId: string): Promise<BookingDTO[]> {
    const bookings = await this.deps.bookings.listByUser(userId);
    return bookings.map((booking) => ({
      ...this.toDTO(booking),
      event: booking.event,
    }));
  }

  verifyIntegrity(booking: BookingRecord): boolean {
    return this.deps.signer.verify(
      {
        eventId: booking.eventId,
        userId: booking.userId,
        priceHistoryId: booking.priceHistoryId,
        tickets: booking.tickets,
        unitPriceCents: booking.unitPriceCents,
        totalCents: booking.totalCents,
      },
      booking.snapshotHmac,
      booking.signingKeyVersion,
    );
  }

  private toDTO(booking: BookingRecord): BookingDTO {
    return {
      id: booking.id,
      eventId: booking.eventId,
      tickets: booking.tickets,
      unitPriceCents: booking.unitPriceCents,
      totalCents: booking.totalCents,
      status: booking.status,
      createdAt: booking.createdAt,
    };
  }
}
