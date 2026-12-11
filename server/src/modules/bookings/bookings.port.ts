import type { EventRepository } from "../events/events.port";

export type BookingStatus = "confirmed" | "cancelled";

export interface BookingRecord {
  id: string;
  userId: string;
  eventId: string;
  priceHistoryId: string;
  tickets: number;
  unitPriceCents: number;
  totalCents: number;
  status: BookingStatus;
  snapshotHmac: string;
  signingKeyVersion: number;
  createdAt: Date;
}

export interface BookingSnapshotFields {
  eventId: string;
  userId: string;
  priceHistoryId: string;
  tickets: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface BookingSigner {
  sign(fields: BookingSnapshotFields): { hmac: string; keyVersion: number };
  verify(
    fields: BookingSnapshotFields,
    hmac: string,
    keyVersion: number,
  ): boolean;
}

export interface CreateBookingCommand {
  userId: string;
  eventId: string;
  tickets: number;
  now: Date;
}

export interface BookingEventSummary {
  name: string;
  venue: string;
  startsAt: Date;
}

export interface BookingWithEvent extends BookingRecord {
  event: BookingEventSummary;
}

export interface BookingRepository {
  createBookingAtomic(command: CreateBookingCommand): Promise<BookingRecord>;
  findById(id: string): Promise<BookingRecord | null>;
  listByUser(userId: string): Promise<BookingWithEvent[]>;
  cancelAtomic(id: string, userId: string, now: Date): Promise<BookingRecord>;
}

export interface BookingsServiceDeps {
  events: EventRepository;
  bookings: BookingRepository;
  signer: BookingSigner;
  clock: { now(): Date };
}
