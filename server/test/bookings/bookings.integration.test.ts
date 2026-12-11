import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { SystemClock } from "../../src/shared/clock";
import { requireTestDatabaseUrl } from "../support/testDatabase";
import {
  BcryptHasher,
  JwtTokenSigner,
} from "../../src/modules/auth/auth.adapters";
import { AuthService } from "../../src/modules/auth/auth.service";
import { PrismaUserRepository } from "../../src/modules/auth/prisma-user.repository";
import { BookingsService } from "../../src/modules/bookings/bookings.service";
import { HmacBookingSigner } from "../../src/modules/bookings/hmac-signer";
import { PrismaBookingRepository } from "../../src/modules/bookings/prisma-booking.repository";
import { EventsService } from "../../src/modules/events/events.service";
import { PrismaEventRepository } from "../../src/modules/events/prisma-event.repository";

const url = requireTestDatabaseUrl();

const prisma = new PrismaClient({ datasources: { db: { url } } });
const hasher = new BcryptHasher();
const tokenSigner = new JwtTokenSigner("integration-test-secret-at-least-32-chars");
const authService = new AuthService({
  users: new PrismaUserRepository(prisma),
  hasher,
  tokens: tokenSigner,
});
const eventsService = new EventsService({
  events: new PrismaEventRepository(prisma),
  clock: new SystemClock(),
});
const bookingSigner = new HmacBookingSigner(
  { 1: "integration-signing-secret-at-least-32ch" },
  1,
);
const bookingsService = new BookingsService({
  events: new PrismaEventRepository(prisma),
  bookings: new PrismaBookingRepository(prisma, bookingSigner),
  signer: bookingSigner,
  clock: new SystemClock(),
});
const app = createApp({ authService, eventsService, bookingsService, tokenSigner });

const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

let adminId = "";
let memberId = "";
let member2Id = "";
let adminToken = "";
let memberToken = "";
let member2Token = "";

async function cleanDb(): Promise<void> {
  await prisma.booking.deleteMany();
  await prisma.eventPriceHistory.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
}

beforeAll(async () => {
  await cleanDb();
  const admin = await prisma.user.create({
    data: {
      email: "admin@example.com",
      passwordHash: await hasher.hash("admin-pass-123"),
      role: "admin",
    },
  });
  const member = await prisma.user.create({
    data: {
      email: "member@example.com",
      passwordHash: await hasher.hash("member-pass-123"),
      role: "user",
    },
  });
  const member2 = await prisma.user.create({
    data: {
      email: "member2@example.com",
      passwordHash: await hasher.hash("member-pass-123"),
      role: "user",
    },
  });
  adminId = admin.id;
  memberId = member.id;
  member2Id = member2.id;
  adminToken = tokenSigner.sign({ sub: admin.id, email: admin.email, role: "admin" });
  memberToken = tokenSigner.sign({ sub: member.id, email: member.email, role: "user" });
  member2Token = tokenSigner.sign({
    sub: member2.id,
    email: member2.email,
    role: "user",
  });
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

async function createEvent(overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post("/api/events")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      code: "EVT-100",
      name: "Jazz Night",
      venue: "Blue Room",
      category: "music",
      startsAt: inDays(2),
      priceCents: 1500,
      capacity: 2,
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body as { id: string; code: string };
}

describe("POST /api/events/:id/book", () => {
  it("books with server-derived snapshot, HMAC, and seat decrement", async () => {
    const event = await createEvent();

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 2 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      eventId: event.id,
      tickets: 2,
      unitPriceCents: 1500,
      totalCents: 3000,
      status: "confirmed",
    });
    expect(res.body).not.toHaveProperty("snapshotHmac");

    const stored = await prisma.booking.findUnique({
      where: { id: res.body.id },
    });
    expect(stored).not.toBeNull();
    const history = await prisma.eventPriceHistory.findFirst({
      where: { eventId: event.id, effectiveTo: null },
    });
    expect(stored?.priceHistoryId).toBe(history?.id);
    expect(stored?.snapshotHmac).toMatch(/^[0-9a-f]{64}$/);
    expect(bookingsService.verifyIntegrity(stored as never)).toBe(true);

    const updated = await prisma.event.findUnique({ where: { id: event.id } });
    expect(updated?.seatsAvailable).toBe(0);
  });

  it("sold out booking returns 409 and leaves seats and bookings unchanged", async () => {
    const event = await createEvent({ code: "EVT-FULL" });
    await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 2 });

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${member2Token}`)
      .send({ tickets: 1 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("sold_out");
    const updated = await prisma.event.findUnique({ where: { id: event.id } });
    expect(updated?.seatsAvailable).toBe(0);
    expect(
      await prisma.booking.count({ where: { eventId: event.id } }),
    ).toBe(1);
  });

  it("rejects invalid ticket counts, unknown events, past events, and anonymous booking", async () => {
    const event = await createEvent({ code: "EVT-VAL", capacity: 10 });

    for (const tickets of [0, -1, 1.5]) {
      const res = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ tickets });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("invalid_tickets");
    }

    const unknown = await request(app)
      .post("/api/events/00000000-0000-0000-0000-000000000000/book")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 1 });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("event_not_found");

    const past = await createEvent({
      code: "EVT-PAST",
      startsAt: new Date(Date.now() - DAY).toISOString(),
    });
    const started = await request(app)
      .post(`/api/events/${past.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 1 });
    expect(started.status).toBe(409);
    expect(started.body.error.code).toBe("already_started");

    const anon = await request(app)
      .post(`/api/events/${event.id}/book`)
      .send({ tickets: 1 });
    expect(anon.status).toBe(401);

    const untouched = await prisma.event.findUnique({
      where: { id: event.id },
    });
    expect(untouched?.seatsAvailable).toBe(10);
  });

  it("later price changes do not rewrite old bookings; new bookings use the new price", async () => {
    const event = await createEvent({ code: "EVT-PRICE", capacity: 10 });
    const first = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 1 });
    expect(first.status).toBe(201);

    const put = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ priceCents: 2800 });
    expect(put.status).toBe(200);

    const stored = await prisma.booking.findUnique({
      where: { id: first.body.id },
    });
    expect(stored?.unitPriceCents).toBe(1500);
    expect(stored?.totalCents).toBe(1500);
    expect(bookingsService.verifyIntegrity(stored as never)).toBe(true);

    const second = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 1 });
    expect(second.body.unitPriceCents).toBe(2800);
    expect(second.body.totalCents).toBe(2800);
  });

  it("tampering with a stored booking price fails integrity verification", async () => {
    const event = await createEvent({ code: "EVT-TAMPER", capacity: 10 });
    const booked = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 2 });
    expect(booked.status).toBe(201);

    await prisma.booking.update({
      where: { id: booked.body.id },
      data: { unitPriceCents: 999, totalCents: 1998 },
    });
    const tampered = await prisma.booking.findUnique({
      where: { id: booked.body.id },
    });
    expect(bookingsService.verifyIntegrity(tampered as never)).toBe(false);

    await prisma.booking.update({
      where: { id: booked.body.id },
      data: { tickets: 5, totalCents: 4995 },
    });
    const tamperedTickets = await prisma.booking.findUnique({
      where: { id: booked.body.id },
    });
    expect(bookingsService.verifyIntegrity(tamperedTickets as never)).toBe(
      false,
    );
  });

  it("two users racing for the last seat produce exactly one booking", async () => {
    const event = await createEvent({ code: "EVT-RACE", capacity: 1 });

    const [a, b] = await Promise.all([
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ tickets: 1 }),
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set("Authorization", `Bearer ${member2Token}`)
        .send({ tickets: 1 }),
    ]);

    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe("sold_out");
    const updated = await prisma.event.findUnique({ where: { id: event.id } });
    expect(updated?.seatsAvailable).toBe(0);
    expect(
      await prisma.booking.count({ where: { eventId: event.id } }),
    ).toBe(1);
  });
});


describe("cancel, my bookings, and delete guard", () => {
  async function bookTickets(
    eventId: string,
    token: string,
    tickets: number,
  ) {
    const res = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${token}`)
      .send({ tickets });
    expect(res.status).toBe(201);
    return res.body as { id: string };
  }

  it("owner cancels once: seats restored, price fields unchanged, integrity holds", async () => {
    const event = await createEvent({ code: "EVT-CXL", capacity: 10 });
    const booked = await bookTickets(event.id, memberToken, 2);

    const res = await request(app)
      .post(`/api/bookings/${booked.id}/cancel`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("cancelled");
    expect(res.body.unitPriceCents).toBe(1500);
    expect(res.body.totalCents).toBe(3000);

    const stored = await prisma.booking.findUnique({
      where: { id: booked.id },
    });
    expect(stored?.status).toBe("cancelled");
    expect(bookingsService.verifyIntegrity(stored as never)).toBe(true);
    const after = await prisma.event.findUnique({ where: { id: event.id } });
    expect(after?.seatsAvailable).toBe(10);
  });

  it("second cancel returns 409 and does not restore seats twice", async () => {
    const event = await createEvent({ code: "EVT-CXL2", capacity: 10 });
    const booked = await bookTickets(event.id, memberToken, 3);
    const first = await request(app)
      .post(`/api/bookings/${booked.id}/cancel`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(first.status).toBe(200);

    const second = await request(app)
      .post(`/api/bookings/${booked.id}/cancel`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("already_cancelled");

    const after = await prisma.event.findUnique({ where: { id: event.id } });
    expect(after?.seatsAvailable).toBe(10);
  });

  it("non-owner cancel returns 403 and leaves the booking confirmed", async () => {
    const event = await createEvent({ code: "EVT-CXL3", capacity: 10 });
    const booked = await bookTickets(event.id, memberToken, 1);

    const res = await request(app)
      .post(`/api/bookings/${booked.id}/cancel`)
      .set("Authorization", `Bearer ${member2Token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("not_owner");

    const stored = await prisma.booking.findUnique({
      where: { id: booked.id },
    });
    expect(stored?.status).toBe("confirmed");
    const after = await prisma.event.findUnique({ where: { id: event.id } });
    expect(after?.seatsAvailable).toBe(9);
  });

  it("cancel after event start returns 409 already_started", async () => {
    const event = await createEvent({ code: "EVT-CXL4", capacity: 10 });
    const booked = await bookTickets(event.id, memberToken, 1);
    await prisma.event.update({
      where: { id: event.id },
      data: { startsAt: new Date(Date.now() - DAY) },
    });

    const res = await request(app)
      .post(`/api/bookings/${booked.id}/cancel`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("already_started");

    const stored = await prisma.booking.findUnique({
      where: { id: booked.id },
    });
    expect(stored?.status).toBe("confirmed");
  });

  it("unknown booking cancel returns 404 and anonymous requests return 401", async () => {
    const missing = await request(app)
      .post("/api/bookings/00000000-0000-0000-0000-000000000000/cancel")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("booking_not_found");

    const anonList = await request(app).get("/api/bookings/me");
    expect(anonList.status).toBe(401);
    const anonCancel = await request(app).post(
      "/api/bookings/00000000-0000-0000-0000-000000000000/cancel",
    );
    expect(anonCancel.status).toBe(401);
  });

  it("my bookings returns only the caller's bookings newest first", async () => {
    const eventA = await createEvent({ code: "EVT-MINE-A", capacity: 10 });
    const eventB = await createEvent({ code: "EVT-MINE-B", capacity: 10 });
    const mine1 = await bookTickets(eventA.id, memberToken, 1);
    const mine2 = await bookTickets(eventB.id, memberToken, 1);
    const theirs = await bookTickets(eventA.id, member2Token, 1);

    const res = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(200);
    const ids = (res.body as Array<{ id: string }>).map((b) => b.id);
    expect(ids).toContain(mine1.id);
    expect(ids).toContain(mine2.id);
    expect(ids).not.toContain(theirs.id);
    const times = (res.body as Array<{ createdAt: string }>).map((b) =>
      new Date(b.createdAt).getTime(),
    );
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const mineEntry = (
      res.body as Array<{
        id: string;
        event?: { name: string; venue: string; startsAt: string };
      }>
    ).find((b) => b.id === mine1.id);
    expect(mineEntry?.event?.name).toBe("Jazz Night");
    expect(mineEntry?.event?.venue).toBe("Blue Room");
    expect(mineEntry?.event?.startsAt).toBe(eventA.startsAt);
  });

  it("delete is blocked by cancelled-only bookings and by confirmed bookings", async () => {
    const cancelledEvent = await createEvent({
      code: "EVT-DEL-CXL",
      capacity: 10,
    });
    const booked = await bookTickets(cancelledEvent.id, memberToken, 1);
    await request(app)
      .post(`/api/bookings/${booked.id}/cancel`)
      .set("Authorization", `Bearer ${memberToken}`);

    const blockedCancelled = await request(app)
      .delete(`/api/events/${cancelledEvent.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(blockedCancelled.status).toBe(409);
    expect(blockedCancelled.body.error.code).toBe("has_bookings");

    const confirmedEvent = await createEvent({
      code: "EVT-DEL-CONF",
      capacity: 10,
    });
    await bookTickets(confirmedEvent.id, memberToken, 1);
    const blockedConfirmed = await request(app)
      .delete(`/api/events/${confirmedEvent.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(blockedConfirmed.status).toBe(409);
    expect(blockedConfirmed.body.error.code).toBe("has_bookings");
  });
});


describe("repository race and concurrent cancel", () => {
  it("repository-level concurrent createBookingAtomic oversells nothing", async () => {
    const event = await createEvent({ code: "EVT-REPO-RACE", capacity: 1 });
    const repo = new PrismaBookingRepository(prisma, bookingSigner);
    const now = new Date();
    const results = await Promise.allSettled([
      repo.createBookingAtomic({
        userId: memberId,
        eventId: event.id,
        tickets: 1,
        now,
      }),
      repo.createBookingAtomic({
        userId: member2Id,
        eventId: event.id,
        tickets: 1,
        now,
      }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(
      (rejected[0] as PromiseRejectedResult).reason,
    ).toMatchObject({ code: "sold_out" });
    const updated = await prisma.event.findUnique({ where: { id: event.id } });
    expect(updated?.seatsAvailable).toBe(0);
    expect(await prisma.booking.count({ where: { eventId: event.id } })).toBe(1);
  });

  it("concurrent cancels restore seats exactly once", async () => {
    const event = await createEvent({ code: "EVT-CXL-RACE", capacity: 10 });
    const booked = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 2 });
    expect(booked.status).toBe(201);

    const [a, b] = await Promise.all([
      request(app)
        .post(`/api/bookings/${booked.body.id}/cancel`)
        .set("Authorization", `Bearer ${memberToken}`),
      request(app)
        .post(`/api/bookings/${booked.body.id}/cancel`)
        .set("Authorization", `Bearer ${memberToken}`),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe("already_cancelled");
    const updated = await prisma.event.findUnique({ where: { id: event.id } });
    expect(updated?.seatsAvailable).toBe(10);
  });

  it("capacity shrink that strands sold seats is rejected, coherent shrink then cancel works", async () => {
    const event = await createEvent({ code: "EVT-SHRINK", capacity: 10 });
    const booked = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tickets: 2 });
    expect(booked.status).toBe(201);

    const shrinkOnly = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ capacity: 9 });
    expect(shrinkOnly.status).toBe(409);
    expect(shrinkOnly.body.error.code).toBe("seats_below_sold");

    const coherent = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ capacity: 9, seatsAvailable: 7 });
    expect(coherent.status).toBe(200);

    const cancelled = await request(app)
      .post(`/api/bookings/${booked.body.id}/cancel`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(cancelled.status).toBe(200);
    const updated = await prisma.event.findUnique({ where: { id: event.id } });
    expect(updated?.seatsAvailable).toBe(9);
    expect(updated?.capacity).toBe(9);
  });
});
