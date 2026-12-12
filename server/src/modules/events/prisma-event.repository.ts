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
    const modelName = (err.meta as { modelName?: string } | undefined)
      ?.modelName;
    if (modelName === "EventPriceHistory") {
      throw new AppError(
        409,
        "price_conflict",
        "Price was changed concurrently; retry",
      );
    }
    const target = JSON.stringify(err.meta?.target ?? "");
    if (target.includes("event_price_history_one_current")) {
      throw new AppError(
        409,
        "price_conflict",
        "Price was changed concurrently; retry",
      );
    }
    throw new AppError(409, "code_taken", "Event code already taken");
  }
  throw err;
}

type EventRow = Awaited<ReturnType<PrismaClient["event"]["findUnique"]>>;

function toRecord(row: NonNullable<EventRow>): EventRecord {
  return row as unknown as EventRecord;
}

export class PrismaEventRepository implements EventRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  async findById(id: string): Promise<EventRecord | null> {
    const row = await this.prisma.event.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async findByCode(code: string): Promise<EventRecord | null> {
    const row = await this.prisma.event.findUnique({ where: { code } });
    return row ? toRecord(row) : null;
  }

  async listUpcoming(now: Date): Promise<EventRecord[]> {
    const rows = await this.prisma.event.findMany({
      where: { startsAt: { gt: now } },
      orderBy: { startsAt: "asc" },
    });
    return rows.map(toRecord);
  }

  async search(filters: SearchFilters, now: Date): Promise<EventRecord[]> {
    const rows = await this.prisma.event.findMany({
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
    return rows.map(toRecord);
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
            description: input.description,
            agenda: input.agenda as unknown as Prisma.InputJsonValue,
            terms: input.terms,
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
        return toRecord(event);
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
        const effectiveCapacity = patch.capacity ?? current.capacity;
        const effectiveSeats = patch.seatsAvailable ?? current.seatsAvailable;
        if (sold > 0 && effectiveCapacity < effectiveSeats + sold) {
          throw new AppError(
            409,
            "seats_below_sold",
            "Seat counts cannot go below tickets already sold",
          );
        }
        if (effectiveSeats > effectiveCapacity) {
          throw new AppError(
            400,
            "invalid_seats",
            "seatsAvailable cannot exceed capacity",
          );
        }
        const updatedRow = await tx.event.updateMany({
          where: {
            id,
            capacity: current.capacity,
            seatsAvailable: current.seatsAvailable,
            priceCents: current.priceCents,
          },
          data: patch as unknown as Prisma.EventUpdateManyMutationInput,
        });
        if (updatedRow.count === 0) {
          throw new AppError(
            409,
            "event_conflict",
            "Event was changed concurrently; retry",
          );
        }
        if (
          patch.priceCents !== undefined &&
          patch.priceCents !== current.priceCents
        ) {
          const currentPrice = await tx.eventPriceHistory.findFirst({
            where: { eventId: id, effectiveTo: null },
            select: { effectiveFrom: true },
          });
          const pivot =
            currentPrice && currentPrice.effectiveFrom > now
              ? currentPrice.effectiveFrom
              : now;
          await tx.eventPriceHistory.updateMany({
            where: { eventId: id, effectiveTo: null },
            data: { effectiveTo: pivot },
          });
          await tx.eventPriceHistory.create({
            data: {
              eventId: id,
              priceCents: patch.priceCents,
              effectiveFrom: pivot,
              effectiveTo: null,
              changedById,
            },
          });
        }
        return toRecord(await tx.event.findUniqueOrThrow({ where: { id } }));
      });
    } catch (err) {
      return mapUniqueError(err);
    }
  }
  async deleteById(id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.event.findUnique({ where: { id } });
      if (!current) return false;
      const bookingCount = await tx.booking.count({
        where: { eventId: id },
      });
      if (bookingCount > 0) {
        throw new AppError(
          409,
          "has_bookings",
          "Event has bookings and cannot be deleted",
        );
      }
      await tx.eventPriceHistory.deleteMany({ where: { eventId: id } });
      await tx.event.delete({ where: { id } });
      return true;
    });
  }

  async addSeats(id: string, seats: number): Promise<EventRecord | null> {
    try {
      const row = await this.prisma.event.update({
        where: { id },
        data: {
          capacity: { increment: seats },
          seatsAvailable: { increment: seats },
        },
      });
      return toRecord(row);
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
