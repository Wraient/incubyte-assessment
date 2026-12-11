import { AppError } from "../../shared/errors";
import type {
  Actor,
  EventPatch,
  EventRecord,
  EventsServiceDeps,
  NewEvent,
  SearchFilters,
} from "./events.port";

export type CreateEventInput = Omit<NewEvent, "createdById">;

export class EventsService {
  private readonly deps: EventsServiceDeps;

  constructor(deps: EventsServiceDeps) {
    this.deps = deps;
  }

  async createEvent(actor: Actor, input: CreateEventInput): Promise<EventRecord> {
    this.requireAdmin(actor);
    const code = input.code.trim();
    if (input.capacity <= 0 || input.seatsAvailable > input.capacity) {
      throw new AppError(400, "invalid_seats", "Invalid seat counts");
    }
    const duplicate = await this.deps.events.findByCode(code);
    if (duplicate) {
      throw new AppError(409, "code_taken", "Event code already taken");
    }
    return this.deps.events.createWithPrice(
      { ...input, code, createdById: actor.userId },
      this.deps.clock.now(),
    );
  }

  async updateEvent(
    actor: Actor,
    id: string,
    patch: EventPatch,
  ): Promise<EventRecord> {
    this.requireAdmin(actor);
    const current = await this.requireEvent(id);
    const cleanPatch: EventPatch = { ...patch };
    if (cleanPatch.code !== undefined) {
      cleanPatch.code = cleanPatch.code.trim();
      if (cleanPatch.code !== current.code) {
        const duplicate = await this.deps.events.findByCode(cleanPatch.code);
        if (duplicate) {
          throw new AppError(409, "code_taken", "Event code already taken");
        }
      }
    }
    const sold = current.capacity - current.seatsAvailable;
    if (
      (cleanPatch.seatsAvailable !== undefined &&
        cleanPatch.seatsAvailable < sold) ||
      (cleanPatch.capacity !== undefined && cleanPatch.capacity < sold)
    ) {
      throw new AppError(
        409,
        "seats_below_sold",
        "Seat counts cannot go below tickets already sold",
      );
    }
    const effectiveCapacity = cleanPatch.capacity ?? current.capacity;
    const effectiveSeats =
      cleanPatch.seatsAvailable ?? current.seatsAvailable;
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
    const updated = await this.deps.events.updateWithPrice(
      id,
      cleanPatch,
      actor.userId,
      this.deps.clock.now(),
    );
    if (!updated) {
      throw new AppError(404, "event_not_found", "Event not found");
    }
    return updated;
  }

  async deleteEvent(
    actor: Actor,
    id: string,
  ): Promise<{ id: string; deleted: true }> {
    this.requireAdmin(actor);
    await this.requireEvent(id);
    const deleted = await this.deps.events.deleteById(id);
    if (!deleted) {
      throw new AppError(404, "event_not_found", "Event not found");
    }
    return { id, deleted: true };
  }

  async addSeats(
    actor: Actor,
    id: string,
    seats: number,
  ): Promise<EventRecord> {
    this.requireAdmin(actor);
    await this.requireEvent(id);
    const updated = await this.deps.events.addSeats(id, seats);
    if (!updated) {
      throw new AppError(404, "event_not_found", "Event not found");
    }
    return updated;
  }

  async listUpcoming(): Promise<EventRecord[]> {
    return this.deps.events.listUpcoming(this.deps.clock.now());
  }

  async searchEvents(filters: SearchFilters): Promise<EventRecord[]> {
    return this.deps.events.search(filters, this.deps.clock.now());
  }

  private requireAdmin(actor: Actor): void {
    if (actor.role !== "admin") {
      throw new AppError(403, "forbidden", "Admin access required");
    }
  }

  private async requireEvent(id: string): Promise<EventRecord> {
    const event = await this.deps.events.findById(id);
    if (!event) {
      throw new AppError(404, "event_not_found", "Event not found");
    }
    return event;
  }
}
