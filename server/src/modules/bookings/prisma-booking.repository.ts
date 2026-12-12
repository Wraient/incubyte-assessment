import type { PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors";
import type {
  BookingRepository,
  BookingRecord,
  BookingSigner,
  BookingWithEvent,
  CreateBookingCommand,
} from "./bookings.port";

export class PrismaBookingRepository implements BookingRepository {
  private readonly prisma: PrismaClient;
  private readonly signer: BookingSigner;

  constructor(prisma: PrismaClient, signer: BookingSigner) {
    this.prisma = prisma;
    this.signer = signer;
  }

  async createBookingAtomic(
    command: CreateBookingCommand,
  ): Promise<BookingRecord> {
    return this.prisma.$transaction(async (tx) => {
      const decremented = await tx.event.updateMany({
        where: {
          id: command.eventId,
          seatsAvailable: { gte: command.tickets },
          startsAt: { gt: command.now },
        },
        data: { seatsAvailable: { decrement: command.tickets } },
      });
      if (decremented.count === 0) {
        const event = await tx.event.findUnique({
          where: { id: command.eventId },
        });
        if (!event) {
          throw new AppError(404, "event_not_found", "Event not found");
        }
        if (event.startsAt <= command.now) {
          throw new AppError(409, "already_started", "Event has already started");
        }
        throw new AppError(409, "sold_out", "Not enough seats left");
      }

      const history = await tx.eventPriceHistory.findFirst({
        where: { eventId: command.eventId, effectiveTo: null },
        orderBy: { effectiveFrom: "desc" },
        select: { id: true, priceCents: true },
      });
      if (!history) {
        throw new AppError(
          500,
          "price_history_missing",
          "Current price history is missing for event",
        );
      }

      const unitPriceCents = history.priceCents;
      const totalCents = command.tickets * unitPriceCents;
      const { hmac, keyVersion } = this.signer.sign({
        eventId: command.eventId,
        userId: command.userId,
        priceHistoryId: history.id,
        tickets: command.tickets,
        unitPriceCents,
        totalCents,
      });

      return tx.booking.create({
        data: {
          userId: command.userId,
          eventId: command.eventId,
          priceHistoryId: history.id,
          tickets: command.tickets,
          unitPriceCents,
          totalCents,
          status: "confirmed",
          snapshotHmac: hmac,
          signingKeyVersion: keyVersion,
        },
      });
    });
  }

  async findById(id: string): Promise<BookingRecord | null> {
    return this.prisma.booking.findUnique({ where: { id } });
  }

  async listByUser(userId: string): Promise<BookingWithEvent[]> {
    const rows = await this.prisma.booking.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        event: { select: { name: true, venue: true, startsAt: true } },
      },
    });
    return rows.map(({ event, ...booking }) => ({ ...booking, event }));
  }

  async cancelAtomic(
    id: string,
    userId: string,
    now: Date,
  ): Promise<BookingRecord> {
    return this.prisma.$transaction(async (tx) => {
      // One join read covers the booking checks and the event start check.
      const booking = await tx.booking.findUnique({
        where: { id },
        include: { event: { select: { startsAt: true } } },
      });
      if (!booking) {
        throw new AppError(404, "booking_not_found", "Booking not found");
      }
      if (booking.userId !== userId) {
        throw new AppError(403, "not_owner", "Booking belongs to another user");
      }
      if (booking.status !== "confirmed") {
        throw new AppError(409, "already_cancelled", "Booking already cancelled");
      }
      if (!booking.event) {
        throw new AppError(404, "event_not_found", "Event not found");
      }
      if (booking.event.startsAt <= now) {
        throw new AppError(409, "already_started", "Event has already started");
      }
      const updated = await tx.booking.updateMany({
        where: { id, userId, status: "confirmed" },
        data: { status: "cancelled" },
      });
      if (updated.count === 0) {
        // Lost a concurrent cancel race after the read above; classify the
        // outcome with a fresh read instead of assuming already_cancelled.
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) {
          throw new AppError(404, "booking_not_found", "Booking not found");
        }
        if (current.userId !== userId) {
          throw new AppError(403, "not_owner", "Booking belongs to another user");
        }
        throw new AppError(409, "already_cancelled", "Booking already cancelled");
      }
      await tx.event.update({
        where: { id: booking.eventId },
        data: { seatsAvailable: { increment: booking.tickets } },
      });
      // Signed snapshot fields are immutable; only status changes, so the
      // cancelled record can be built from the row already read.
      const { event: _event, ...record } = booking;
      return { ...record, status: "cancelled" as const };
    });
  }
}
