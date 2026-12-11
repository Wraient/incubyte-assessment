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
