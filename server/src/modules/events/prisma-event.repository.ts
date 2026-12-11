import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors";
import type {
  EventPatch,
  EventRecord,
  EventRepository,
  NewEvent,
  PriceHistoryRecord,
  SearchFilters,
} from "./events.port";

function mapUniqueError(err: unknown): never {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === "P2002"
  ) {
    throw new AppError(409, "code_taken", "Event code already taken");
  }
  throw err;
}

export class PrismaEventRepository implements EventRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  async findById(id: string): Promise<EventRecord | null> {
    return this.prisma.event.findUnique({ where: { id } });
  }

  async findByCode(code: string): Promise<EventRecord | null> {
    return this.prisma.event.findUnique({ where: { code } });
  }

  async listUpcoming(now: Date): Promise<EventRecord[]> {
    return this.prisma.event.findMany({
      where: { startsAt: { gt: now } },
      orderBy: { startsAt: "asc" },
    });
  }

  async search(filters: SearchFilters, now: Date): Promise<EventRecord[]> {
    return this.prisma.event.findMany({
      where: {
        startsAt: {
          gt: now,
          ...(filters.from ? { gte: filters.from } : {}),
          ...(filters.to ? { lte: filters.to } : {}),
        },
        ...(filters.name
          ? { name: { contains: filters.name, mode: "insensitive" as const } }
          : {}),
        ...(filters.venue
          ? { venue: { contains: filters.venue, mode: "insensitive" as const } }
          : {}),
        ...(filters.category
          ? {
              category: {
                equals: filters.category,
                mode: "insensitive" as const,
              },
            }
          : {}),
        ...(filters.minPriceCents !== undefined ||
        filters.maxPriceCents !== undefined
          ? {
              priceCents: {
                ...(filters.minPriceCents !== undefined
                  ? { gte: filters.minPriceCents }
                  : {}),
                ...(filters.maxPriceCents !== undefined
                  ? { lte: filters.maxPriceCents }
                  : {}),
              },
            }
          : {}),
      },
      orderBy: { startsAt: "asc" },
    });
  }

  async createWithPrice(
    input: NewEvent,
    effectiveFrom: Date,
  ): Promise<EventRecord> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const event = await tx.event.create({
          data: {
            code: input.code,
            name: input.name,
            venue: input.venue,
            category: input.category,
            startsAt: input.startsAt,
            priceCents: input.priceCents,
            capacity: input.capacity,
            seatsAvailable: input.seatsAvailable,
            createdById: input.createdById,
          },
        });
        await tx.eventPriceHistory.create({
          data: {
            eventId: event.id,
            priceCents: input.priceCents,
            effectiveFrom,
            effectiveTo: null,
            changedById: input.createdById,
          },
        });
        return event;
      });
    } catch (err) {
      return mapUniqueError(err);
    }
  }

  async updateWithPrice(
    id: string,
    patch: EventPatch,
    changedById: string,
    now: Date,
  ): Promise<EventRecord | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.event.findUnique({ where: { id } });
        if (!current) return null;
        const sold = current.capacity - current.seatsAvailable;
        if (
          (patch.seatsAvailable !== undefined && patch.seatsAvailable < sold) ||
          (patch.capacity !== undefined && patch.capacity < sold)
        ) {
          throw new AppError(
            409,
            "seats_below_sold",
            "Seat counts cannot go below tickets already sold",
          );
        }
        if (
          patch.priceCents !== undefined &&
          patch.priceCents !== current.priceCents
        ) {
          await tx.eventPriceHistory.updateMany({
            where: { eventId: id, effectiveTo: null },
            data: { effectiveTo: now },
          });
          await tx.eventPriceHistory.create({
            data: {
              eventId: id,
              priceCents: patch.priceCents,
              effectiveFrom: now,
              effectiveTo: null,
              changedById,
            },
          });
        }
        return tx.event.update({ where: { id }, data: patch });
      });
    } catch (err) {
      return mapUniqueError(err);
    }
  }

  async deleteById(id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.event.findUnique({ where: { id } });
      if (!current) return false;
      const confirmed = await tx.booking.count({
        where: { eventId: id, status: "confirmed" },
      });
      if (confirmed > 0) {
        throw new AppError(
          409,
          "has_bookings",
          "Event has confirmed bookings and cannot be deleted",
        );
      }
      await tx.booking.deleteMany({ where: { eventId: id } });
      await tx.eventPriceHistory.deleteMany({ where: { eventId: id } });
      await tx.event.delete({ where: { id } });
      return true;
    });
  }

  async addSeats(id: string, seats: number): Promise<EventRecord | null> {
    try {
      return await this.prisma.event.update({
        where: { id },
        data: {
          capacity: { increment: seats },
          seatsAvailable: { increment: seats },
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2025"
      ) {
        return null;
      }
      throw err;
    }
  }

  async currentPriceHistory(
    eventId: string,
  ): Promise<PriceHistoryRecord | null> {
    return this.prisma.eventPriceHistory.findFirst({
      where: { eventId, effectiveTo: null },
      orderBy: { effectiveFrom: "desc" },
    });
  }
}
