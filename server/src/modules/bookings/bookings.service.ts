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
    // Existence, start-time, and seat checks live in the atomic decrement
    // inside createBookingAtomic; a service pre-read would only duplicate
    // them (and could go stale before the transaction runs).
    let booking: BookingRecord;
    try {
      booking = await this.deps.bookings.createBookingAtomic({
        userId,
        eventId,
        tickets,
        now: this.deps.clock.now(),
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
    // cancelAtomic re-checks existence, ownership, status, and start time
    // inside the transaction; reading the booking/event here first would
    // only repeat those reads outside the transaction.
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
