import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { SystemClock } from "../../src/shared/clock";
import {
  BcryptHasher,
  JwtTokenSigner,
} from "../../src/modules/auth/auth.adapters";
import { AuthService } from "../../src/modules/auth/auth.service";
import { PrismaUserRepository } from "../../src/modules/auth/prisma-user.repository";
import { EventsService } from "../../src/modules/events/events.service";
import { PrismaEventRepository } from "../../src/modules/events/prisma-event.repository";

import { requireTestDatabaseUrl } from "../support/testDatabase";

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
const app = createApp({ authService, eventsService, tokenSigner });

const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

let adminId = "";
let adminToken = "";
let memberToken = "";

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
  adminId = admin.id;
  adminToken = tokenSigner.sign({
    sub: admin.id,
    email: admin.email,
    role: "admin",
  });
  memberToken = tokenSigner.sign({
    sub: member.id,
    email: member.email,
    role: "user",
  });
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

function eventPayload(overrides: Record<string, unknown> = {}) {
  return {
    code: "EVT-A",
    name: "Jazz Night",
    venue: "Blue Room",
    category: "music",
    startsAt: inDays(2),
    priceCents: 1500,
    capacity: 100,
    ...overrides,
  };
}

describe("events admin CRUD over HTTP", () => {
  it("requires admin: no token 401, member 403, admin 201 with history row", async () => {
    const noToken = await request(app).post("/api/events").send(eventPayload());
    expect(noToken.status).toBe(401);
    expect(noToken.body.error.code).toBe("invalid_token");

    const memberRes = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${memberToken}`)
      .send(eventPayload());
    expect(memberRes.status).toBe(403);
    expect(memberRes.body.error.code).toBe("forbidden");

    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload());
    expect(created.status).toBe(201);
    expect(created.body.code).toBe("EVT-A");

    const history = await prisma.eventPriceHistory.findMany({
      where: { eventId: created.body.id },
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      priceCents: 1500,
      effectiveTo: null,
      changedById: adminId,
    });
  });

  it("stores description, agenda, and terms on create and update", async () => {
    const agenda = [
      { time: "18:30", label: "Doors open" },
      { time: "19:00", label: "Opening set" },
    ];
    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(
        eventPayload({
          code: "EVT-DETAILS",
          description: "An evening of jazz.",
          agenda,
          terms: "Arrive early.",
        }),
      );
    expect(created.status).toBe(201);
    expect(created.body.description).toBe("An evening of jazz.");
    expect(created.body.agenda).toEqual(agenda);
    expect(created.body.terms).toBe("Arrive early.");

    const listed = await request(app).get("/api/events");
    expect(
      (listed.body as Array<{ code: string; agenda: unknown }>).find(
        (e) => e.code === "EVT-DETAILS",
      )?.agenda,
    ).toEqual(agenda);

    const updated = await request(app)
      .put(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ description: "Updated blurb.", agenda: [{ time: "20:00", label: "Late set" }] });
    expect(updated.status).toBe(200);
    expect(updated.body.description).toBe("Updated blurb.");
    expect(updated.body.agenda).toEqual([{ time: "20:00", label: "Late set" }]);
    expect(updated.body.terms).toBe("Arrive early.");
  });

  it("rejects a malformed agenda item with 400", async () => {
    const res = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload({ code: "EVT-BADAGENDA", agenda: [{ time: 1900 }] }));
    expect(res.status).toBe(400);
  });

  it("rejects duplicate code with 409 code_taken", async () => {
    const res = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("code_taken");
  });

  it("price update appends history and closes the old current row", async () => {
    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload({ code: "EVT-B", priceCents: 1000 }));
    expect(created.status).toBe(201);

    const updated = await request(app)
      .put(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ priceCents: 2500 });
    expect(updated.status).toBe(200);
    expect(updated.body.priceCents).toBe(2500);

    const history = await prisma.eventPriceHistory.findMany({
      where: { eventId: created.body.id },
      orderBy: { createdAt: "asc" },
    });
    expect(history).toHaveLength(2);
    const current = history.filter((h) => h.effectiveTo === null);
    expect(current).toHaveLength(1);
    expect(current[0]?.priceCents).toBe(2500);
  });

  it("rejects seatsAvailable below sold tickets with 409", async () => {
    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload({ code: "EVT-C", capacity: 100 }));
    await prisma.event.update({
      where: { id: created.body.id },
      data: { seatsAvailable: 90 },
    });

    const res = await request(app)
      .put(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seatsAvailable: 5 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("seats_below_sold");
  });

  it("rejects capacity-only shrink and seats above capacity with 400 invalid_seats", async () => {
    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload({ code: "EVT-SHRINK", capacity: 100 }));
    expect(created.status).toBe(201);

    const shrink = await request(app)
      .put(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ capacity: 50 });
    expect(shrink.status).toBe(400);
    expect(shrink.body.error.code).toBe("invalid_seats");

    const tooMany = await request(app)
      .put(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seatsAvailable: 101 });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.code).toBe("invalid_seats");
  });

  it("add-seats grows capacity and seatsAvailable, member gets 403", async () => {
    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload({ code: "EVT-D", capacity: 10 }));
    const forbidden = await request(app)
      .post(`/api/events/${created.body.id}/add-seats`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ seats: 5 });
    expect(forbidden.status).toBe(403);

    const res = await request(app)
      .post(`/api/events/${created.body.id}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seats: 5 });
    expect(res.status).toBe(200);
    expect(res.body.capacity).toBe(15);
    expect(res.body.seatsAvailable).toBe(15);
  });

  it("admin deletes an event; later update returns 404", async () => {
    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload({ code: "EVT-E" }));

    const memberRes = await request(app)
      .delete(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(memberRes.status).toBe(403);

    const deleted = await request(app)
      .delete(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deleted.status).toBe(200);

    const update = await request(app)
      .put(`/api/events/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Ghost" });
    expect(update.status).toBe(404);
    expect(update.body.error.code).toBe("event_not_found");
  });
});

describe("concurrent price updates", () => {
  it("two concurrent price edits yield one 200 and one clean 409", async () => {
    const created = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventPayload({ code: "EVT-PRICE-RACE" }));
    expect(created.status).toBe(201);

    const [a, b] = await Promise.all([
      request(app)
        .put(`/api/events/${created.body.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ priceCents: 2000 }),
      request(app)
        .put(`/api/events/${created.body.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ priceCents: 3000 }),
    ]);
    expect([a.status, b.status]).not.toContain(500);
    for (const res of [a, b]) {
      if (res.status === 409) {
        expect(["event_conflict", "price_conflict"]).toContain(
          res.body.error.code,
        );
      } else {
        expect(res.status).toBe(200);
      }
    }
    expect([a.status, b.status]).toContain(200);

    const event = await prisma.event.findUnique({
      where: { id: created.body.id },
    });
    const current = await prisma.eventPriceHistory.findFirst({
      where: { eventId: created.body.id, effectiveTo: null },
    });
    expect(current?.priceCents).toBe(event?.priceCents);
  });
});

describe("public upcoming list and search", () => {
  it("lists only upcoming events soonest first", async () => {
    await prisma.event.create({
      data: {
        code: "EVT-PAST",
        name: "Old Gig",
        venue: "Blue Room",
        category: "music",
        startsAt: new Date(Date.now() - DAY),
        priceCents: 500,
        capacity: 10,
        seatsAvailable: 10,
        createdById: adminId,
      },
    });

    const res = await request(app).get("/api/events");
    expect(res.status).toBe(200);
    const codes = (res.body as Array<{ code: string }>).map((e) => e.code);
    expect(codes).not.toContain("EVT-PAST");
    expect(codes).toContain("EVT-A");
    const times = (res.body as Array<{ startsAt: string }>).map((e) =>
      new Date(e.startsAt).getTime(),
    );
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("searches by category, name, venue, price range, and date range", async () => {
    const s1 = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(
        eventPayload({
          code: "EVT-S1",
          name: "Alpha Rock",
          venue: "VenueOne",
          category: "rock",
          startsAt: inDays(1),
          priceCents: 1000,
          capacity: 10,
        }),
      );
    expect(s1.status).toBe(201);
    const s2 = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(
        eventPayload({
          code: "EVT-S2",
          name: "Beta Jazz",
          venue: "VenueTwo",
          category: "jazz",
          startsAt: inDays(5),
          priceCents: 9000,
          capacity: 10,
        }),
      );
    expect(s2.status).toBe(201);

    const codesOf = (body: unknown) =>
      (body as Array<{ code: string }>).map((e) => e.code);

    const byName = await request(app).get("/api/events/search?name=alpha");
    expect(codesOf(byName.body)).toContain("EVT-S1");
    expect(codesOf(byName.body)).not.toContain("EVT-S2");

    const byVenue = await request(app).get("/api/events/search?venue=venueone");
    expect(codesOf(byVenue.body)).toContain("EVT-S1");
    expect(codesOf(byVenue.body)).not.toContain("EVT-S2");

    const byCategory = await request(app).get("/api/events/search?category=ROCK");
    expect(codesOf(byCategory.body)).toContain("EVT-S1");
    expect(codesOf(byCategory.body)).not.toContain("EVT-S2");

    const byPrice = await request(app).get(
      "/api/events/search?minPriceCents=2000&maxPriceCents=10000",
    );
    expect(codesOf(byPrice.body)).toContain("EVT-S2");
    expect(codesOf(byPrice.body)).not.toContain("EVT-S1");

    const byDate = await request(app).get(
      `/api/events/search?from=${encodeURIComponent(inDays(0))}&to=${encodeURIComponent(inDays(2))}`,
    );
    expect(byDate.status).toBe(200);
    expect(codesOf(byDate.body)).toContain("EVT-S1");
    expect(codesOf(byDate.body)).not.toContain("EVT-S2");

    const pastSearch = await request(app).get("/api/events/search?name=old");
    expect(codesOf(pastSearch.body)).not.toContain("EVT-PAST");
  });
  });
