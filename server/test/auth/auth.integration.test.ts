import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import {
  BcryptHasher,
  JwtTokenSigner,
} from "../../src/modules/auth/auth.adapters";
import { AuthService } from "../../src/modules/auth/auth.service";
import { PrismaUserRepository } from "../../src/modules/auth/prisma-user.repository";

const url = process.env.TEST_DATABASE_URL ?? process.env.DIRECT_URL;
if (!url) {
  throw new Error("TEST_DATABASE_URL or DIRECT_URL must be set for integration tests");
}

const prisma = new PrismaClient({ datasources: { db: { url } } });
const authService = new AuthService({
  users: new PrismaUserRepository(prisma),
  hasher: new BcryptHasher(),
  tokens: new JwtTokenSigner("integration-test-secret-at-least-32-chars"),
});
const app = createApp({ authService });

beforeAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.eventPriceHistory.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await authService.seedAdmin({
    email: "admin@example.com",
    password: "admin-pass-123",
  });
});

afterAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.eventPriceHistory.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("POST /api/auth/register", () => {
  it("registers, hashes password in DB, returns token and user role", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "Person@Example.com", password: "secret123" });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: "person@example.com",
      role: "user",
    });
    expect(typeof res.body.token).toBe("string");

    const stored = await prisma.user.findUnique({
      where: { email: "person@example.com" },
    });
    expect(stored?.passwordHash).not.toBe("secret123");
    expect(stored?.passwordHash.startsWith("$2")).toBe(true);
  });

  it("rejects duplicate email case-insensitively with 409 email_taken", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "PERSON@example.com", password: "secret123" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("email_taken");
  });

  it("rejects registering with the seeded admin email", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "admin@example.com", password: "secret123" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("email_taken");
  });

  it("rejects short passwords with validation_failed", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "short@example.com", password: "abc" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_failed");
  });
});

describe("POST /api/auth/login", () => {
  it("logs in with valid credentials and seeded admin can log in", async () => {
    const userRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "person@example.com", password: "secret123" });
    expect(userRes.status).toBe(200);
    expect(userRes.body.user.role).toBe("user");

    const adminRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@example.com", password: "admin-pass-123" });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.user.role).toBe("admin");
  });

  it("returns generic 401 for wrong password", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "person@example.com", password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({
      code: "invalid_credentials",
      message: "Invalid email or password",
    });
  });
});

describe("seedAdmin against the database", () => {
  it("second seed returns the same admin and creates no duplicate", async () => {
    const before = await prisma.user.count({
      where: { email: "admin@example.com" },
    });
    const again = await authService.seedAdmin({
      email: "admin@example.com",
      password: "another-password",
    });
    const after = await prisma.user.count({
      where: { email: "admin@example.com" },
    });

    expect(before).toBe(1);
    expect(after).toBe(1);
    expect(again?.role).toBe("admin");
  });
});
